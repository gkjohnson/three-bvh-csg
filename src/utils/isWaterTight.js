import { HalfEdgeMap } from '../core/HalfEdgeMap.js';
import { getUnmatchedEdges } from '../core/utils/halfEdgeUtils.js';

export function isWaterTight( geometry, openEdges = null ) {

	if ( geometry.isMesh ) {

		geometry = geometry.geometry;

	}

	const halfEdgeMap = new HalfEdgeMap();
	halfEdgeMap.matchDisjointEdges = true;
	halfEdgeMap.updateFrom( geometry );

	if ( openEdges ) {

		getUnmatchedEdges( halfEdgeMap.unmatchedDisjointEdges, openEdges );

	}

	return halfEdgeMap.isFullyConnected();

}
