import { BufferGeometry, BufferAttribute, Matrix4, Matrix3 } from 'three';
import { GeometryBuilder } from '../src/core/operations/GeometryBuilder.js';
import { Brush } from '../src/core/Brush.js';

describe( 'GeometryBuilder update ranges', () => {

	function setup() {

		const builder = new GeometryBuilder();
		const source = new BufferGeometry();
		source.setAttribute( 'position', new BufferAttribute( new Float32Array( [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] ), 3 ) );
		const target = new BufferGeometry();
		const build = ( indices = [ 0, 1, 2 ] ) => {

			builder.initFromGeometry( source, Object.keys( source.attributes ) );
			for ( const index of indices ) {

				builder.appendIndexFromGeometry( source, new Matrix4(), new Matrix3(), 0, index );

			}

			builder.buildGeometry( target, [ { index: 0, materialIndex: 0 } ] );

		};

		return { source, target, build };

	}

	it( 'preserves same-sized buffers and accumulates pending scalar update ranges', () => {

		const { source, target, build } = setup();
		build();
		const { position } = target.attributes;
		const { index } = target;
		position.clearUpdateRanges();
		const indexVersion = index.version;
		source.attributes.position.setX( 1, 2 );
		build();
		expect( target.attributes.position ).toBe( position );
		expect( target.index ).toBe( index );
		expect( position.updateRanges ).toEqual( [ { start: 3, count: 1 } ] );
		expect( index.version ).toBe( indexVersion );
		source.attributes.position.setY( 2, 3 );
		build();
		expect( position.updateRanges ).toEqual( [ { start: 3, count: 1 }, { start: 7, count: 1 } ] );
		expect( Array.from( position.array ) ).toEqual( [ 0, 0, 0, 2, 0, 0, 0, 3, 0 ] );
		const version = position.version;
		build();
		expect( position.version ).toBe( version );

	} );

	it( 'tracks changed index elements and replaces resized index buffers', () => {

		const { target, build } = setup();
		build( [ 0, 1, 2, 0, 2, 1 ] );
		const { index } = target;
		index.clearUpdateRanges();
		build( [ 0, 1, 2, 0, 1, 2 ] );
		expect( target.index ).toBe( index );
		expect( index.updateRanges ).toEqual( [ { start: 4, count: 2 } ] );
		expect( Array.from( index.array ) ).toEqual( [ 0, 1, 2, 0, 1, 2 ] );
		build();
		expect( target.index ).not.toBe( index );
		expect( target.index.count ).toBe( 3 );
		expect( target.drawRange.count ).toBe( 3 );

	} );

	it.each( [ 3, 4 ] )( 'does not reuse narrow attributes with item size %i', itemSize => {

		const { source, target, build } = setup();
		const color = new BufferAttribute( new Uint8Array( 3 * itemSize ), itemSize, true );
		source.setAttribute( 'color', color );
		build();
		const previous = target.attributes.color;
		color.array[ 1 ] = 255;
		build();
		expect( target.attributes.color ).not.toBe( previous );
		expect( target.attributes.color.array[ 1 ] ).toBe( 1 );
		expect( target.attributes.color.updateRanges ).toEqual( [] );

	} );

	it( 'rebuilds the brush cache after an identical result invalidates its BVH', () => {

		const { target, build } = setup();
		build();
		const brush = new Brush( target );
		brush.prepareGeometry();
		expect( target.boundsTree ).toBeTruthy();
		build();
		expect( target.boundsTree ).toBeNull();
		brush.prepareGeometry();
		expect( target.boundsTree ).toBeTruthy();

	} );

} );
