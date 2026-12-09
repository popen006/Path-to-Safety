const depthReplays={survey:{},full:{}};
let selectedPeakDepth=0.72;
function floodDepthAt(t){return selectedPeakDepth*Math.max(0,Math.min(1,(t-50)/90));}
function floodSeverity(t){return floodDepthAt(t)/1.8;}
