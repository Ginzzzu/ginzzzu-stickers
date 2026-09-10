export const moduleState = {
  data: {
    journalPromise: null,
    transferringPageIds: new Set()
  },
  render: {
    generation: 0,
    pageRefreshEpoch: 0,
    pageRefreshSequence: 0,
    latestPageRefreshes: new Map()
  },
  ui: {
    topZIndex: 1,
    resizeFrame: 0
  },
  canvas: {
    transformFrame: 0,
    activePlacementCleanup: null,
    lastAnimatedSceneId: null,
    lastSceneId: null
  },
  player: {
    canvasTransformFrame: 0,
    tokenPointerStage: null,
    clickedTokenRef: null
  },
  layout: {
    writeQueue: Promise.resolve()
  },
  catalog: {
    windowPosition: null
  },
  sharing: {
    broadcastTimer: 0,
    socketRegistered: false,
    receivedShares: new Map(),
    uiState: new Map(),
    dismissQueues: new Map()
  },
  tokens: {
    visibilityTimer: 0
  },
  menu: {
    activePageId: null
  },
  editor: {
    states: new Map(),
    locallyUpdatingPageIds: new Set()
  },
  selection: {
    ids: new Set()
  }
};
