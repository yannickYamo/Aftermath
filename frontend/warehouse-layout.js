import { scopeMarkup } from './warehouse-scope.js'
import { desks } from './warehouse-workspace.js'
import { shortName } from './warehouse-editor.js'
import { trainingMethod, routeGuide } from './warehouse-story.js'
import { FAULTS, startingPolicy, fleetSizes } from './warehouse.js'

export function routeLayout(recorded, release) {
  return `<section id="warehouse">
    <div class="whRunLine"><small>Factory route</small><span id="whRunPlan" aria-live="polite">Plan delivery</span><button id="routeDiscard" hidden>Discard edits</button>
      <button id="routeFleet" hidden>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h6v6H3zM15 4h6v6h-6zM3 14h6v6H3zM15 14h6v6h-6z"/></svg>
        <span></span>
      </button>
      <button id="routeOverview" hidden aria-haspopup="dialog">Route fleet</button>
      <button id="routeReference" ${release ? '' : 'hidden'} aria-label="Other study · 80 published walks · Separate study">Other study · 80 published walks ↗</button>
    </div>
    <div class="whHeading">
      <div><h2 tabindex="-1">Dock in 12 seconds</h2>
      <p>Follow the turns, avoid red zones and stop for 0.50 s. Start on a clear floor, then add a hazard.</p></div>
      <button id="warehouseExample" ${recorded ? 'hidden' : ''}>Load example route &amp; results ↗</button>
    </div>
    <div id="warehouseScore" hidden>
      <div class="whOutcome"><div><small id="warehouseSource"></small><span id="warehouseFaster"></span></div>
        <div><h3 id="warehouseResult" tabindex="-1" aria-live="polite"></h3><span id="pathTotals"></span></div>
        <p><span id="pathAdvice"></span> <strong id="pathVerdict"></strong></p></div>
      <div class="whWhy"><p id="warehouseFinding"></p>
        <div class="whInspect">
          <button id="routeDecisive"></button>
          <button id="routeGraph" aria-controls="warehousePlayback" aria-label="Graph for the selected replay">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3v17h18M4 14l5-6 5 5 7-9"/></svg>Graph
          </button>
        </div>
      </div>
    </div>
    ${workspace(recorded)}</section>`
}

function workspace(recorded) {
  return `<div class="whGrid">
      <div id="pathViews" role="group" aria-label="Investigate this Factory route" hidden>
        ${desks}
        <button data-pane="sensors">Sensors &amp; motors</button>
        <button data-pane="setup" ${recorded ? 'hidden' : ''}>Edit path</button>
        <span id="routeQuestion" role="status"></span>
        <button id="pathNext" class="whPrimary" hidden></button>
      </div>
      <div id="routeVisual">
        <div class="whCameras" role="group" aria-label="Replay camera">
          <button data-camera="map">Map</button><button data-camera="wide">3D floor</button><button data-camera="follow">Follow</button>
          <span id="cameraInfo"></span>
        </div>
        <div id="routeStage" hidden></div>
        <div id="warehouseMap"></div>
      </div>
      ${scopeMarkup}
      <div class="whRail">
      <div id="routeDesign" hidden></div>
      <div id="routePolicy" hidden>
        <div id="routeLearning"></div>
        <div id="routePractice" hidden></div>
        <button id="routeTune" hidden>Start from this duck’s settings →</button>
      </div>
      <div id="routeEvidence" hidden></div>
      <div id="pathSensors"></div>
      ${setup(recorded)}
      ${study()}
      </div></div></div>`
}

function setup(recorded) {
  return `<div class="whSetup" ${recorded ? 'hidden' : ''}>
        <div class="whMission"><strong id="hazardTitle">Add hazards</strong><span id="hazardCount">Combine up to 4</span></div>
        <div id="warehouseFault" role="group" aria-label="Hazard">
          ${Object.entries(FAULTS)
            .filter(([kind]) => kind !== 'none')
            .map(
              ([kind, name]) =>
                `<button data-hazard="${kind}" aria-pressed="false">${shortName(kind)}<span>${name.split(' · ')[1]}</span></button>`
            )
            .join('')}
        </div>
        <div id="hazardFields" hidden></div>
        <div id="pathPlace" hidden>
          <span id="pathLocation"></span>
          <button id="pathClear" hidden>Remove</button>
          <button id="pathMove">Move</button>
          <button id="pathTimed">Use timing</button>
        </div>
        <details id="fleetRecipe">
          <summary>Training settings <span id="recipeSummary"></span></summary>
          <label>Training rounds<select id="routeEpochs" aria-describedby="trainingChoice"><option value="1">1 · Quick search</option><option value="3" selected>3 · Standard search</option><option value="5">5 · Extended search</option></select></label>
          <p id="trainingChoice"></p>
          <label>Starting speed <output for="routeSpeed"></output><input id="routeSpeed" type="range" min="14" max="32" step="0.1" value="${startingPolicy.speed * 100}"></label>
          <label>Steering gain <output for="routeGain"></output><input id="routeGain" type="range" min="0.4" max="5" step="0.001" value="${startingPolicy.gain}"></label>
          <p id="routeTurn"></p>
          <p>One round tests the leader and three alternatives on the same sensor noise.</p>
          <button id="routeDefaults">Reset training settings</button>
        </details>
        <label id="routeSize">Test on this route
          <select id="fleetSize" aria-describedby="routeSizeHelp">${fleetSizes.map((n) => `<option value="${n}">${n} pairs</option>`).join('')}</select>
        </label>
        <p id="routeSizeHelp"></p>
        <div class="whActions">
          <button id="warehouseRetest" hidden>Test saved policy</button>
          <button id="warehouseTrain" class="whPrimary">Train controller →</button>
          <button id="warehouseStop" hidden>Stop</button>
        </div>
        <progress id="warehouseProgress" hidden aria-label="Simulations complete"></progress>
        <div id="trainingBoard" hidden>
          <div id="trainingRounds"></div>
          <strong id="trainingLeader"></strong>
          <div id="trainingComparison"></div>
          <div id="trainingPairs" aria-label="Paired tests"></div>
          <p id="fleetLatest"></p>
        </div>
        <p role="status" id="warehouseStatus"></p>
        <button id="warehouseRestore" hidden>Reopen saved training</button>
      </div>
      `
}

function study() {
  return `<div class="whStudy">
        ${routeGuide}
        <div id="pathTests" hidden>
          <div id="routeGate"></div>
          <div class="whCoach"><span id="learningHint"></span><button id="learningLink"></button></div>
          <div id="warehousePairs"></div>
          <p id="warehouseContrast"></p>
          <p id="pathBoundary"></p>
        </div>
        <div id="warehouseTraining" hidden>
          <details id="attemptHistory"><summary></summary>
          <div class="whMission"><strong id="epochTitle"></strong><span>Cross-entropy search</span></div>
          <p>Each round uses fresh tracker noise. The best two scores guide the next search. Pick a duck to replay its attempt.</p>
          <button id="pathSearch" popovertarget="searchZoom"></button>
          <div popover id="searchZoom" role="region" aria-label="Training rounds">
            <div class="whMission"><strong>How the search moved</strong><button popovertarget="searchZoom" popovertargetaction="hide">Close</button></div>
            <div id="rounds" role="group" aria-label="Inspect one epoch"></div>
            <div id="zoomPlot"></div>
            <p>Gold rings mark the best score. Teal docked. Coral missed. Choose a trial to replay it.</p>
            <div id="zoomTrials"></div>
          </div>
          <p>Teal docked · Coral missed · Gold rings mark the highest score in each round.</p>
          <div id="warehouseEpochs"></div>
          </details>
        </div>
        ${trainingMethod}
        <div id="routeLinks" hidden>
          <button id="warehouseSave" hidden>Save trials · JSON ↓</button>
        </div>
`
}
