import { sensors } from './faults.js'
import { HZ } from './contract.js'

// Describe the intervention in terms of the two walks. A compound trial
// retains the other event, so its reference is not a clean walk.
export function contrast(kind, setting, repeated = false) {
  switch (kind) {
    case 'push':
      return {
        variable: 'push force',
        pair: repeated
          ? 'Two ' + setting.forceN + ' N pushes vs no pushes'
          : setting.forceN + ' N push vs no push',
        condition: repeated ? 'without either push' : 'without the push',
        watch:
          'Watch the body turn after a push. How soon does the controller adjust the motor targets?'
      }
    case 'delay':
      return {
        variable: 'sensor lag',
        pair:
          (setting.seed != null ? '3 × ' : setting.sensor ? sensors[setting.sensor] + ' · ' : '') +
          (setting.lagTicks * 1000) / HZ +
          ' ms lag vs current readings',
        condition: 'with current sensor readings',
        watch:
          'The controller gets older sensor readings. Does its motor command change before the body moves differently?'
      }
    case 'slip':
      return {
        variable: 'grip',
        pair: 'Slick floor vs normal grip',
        condition: 'with normal grip',
        watch: 'Watch the lean when the grip changes. How does the controller respond?'
      }
    case 'sticky':
      return {
        variable: 'adhesion',
        pair: 'Foot adhesion on vs off',
        condition: 'if the floor stopped pulling on the feet',
        watch: 'The floor pulls on each foot in contact. Watch the next step as the foot lifts.'
      }
    case 'platform':
      return {
        variable: 'platform motion',
        pair: 'Moving vs still platform',
        condition: 'if the platform stayed still',
        watch:
          'The floor moves out and back in 0.60 s. Watch how the robot tries to stay over its feet.'
      }
    default:
      throw Error('Expected one change to compare')
  }
}

export function comparisonButton(button, pair, recorded = false) {
  const caption = document.createElement('span')
  caption.className = 'comparePair'
  caption.textContent = pair
  button.replaceChildren(recorded ? 'Compare recordings → ' : 'Compare walks → ', caption)
}
