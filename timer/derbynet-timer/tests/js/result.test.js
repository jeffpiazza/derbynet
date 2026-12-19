'use strict';

// Run with node --test timer/derbynet-timer/tests/js/result.test.js
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

// Load the browser scripts together. Capture the messages just before transport.
function heat(mask, ignorePlace = false) {
  const context = vm.createContext({
    $() {},  // Skip document-ready initialization.
    Flag: {debug_serial: {value: false}, ignore_place: {value: ignorePlace}},
    g_logger: {internal_msg() {}},
    g_version: {branch: 'test', revision: 'test'}
  });
  for (const file of ['events.js', 'result.js', 'timer_proxy.js', 'host_poller.js']) {
    const filename = path.join(__dirname, '../../src/js', file);
    vm.runInContext(readFileSync(filename, 'utf8'), context, {filename});
  }
  const {HostPoller, TimerEvent, TimerProxy} =
      vm.runInContext('({HostPoller, TimerEvent, TimerProxy})', context);
  const finished = [];
  HostPoller.prototype.sendMessage = function(msg) {
    if (msg.message == 'FINISHED') finished.push({...msg});
  };
  new HostPoller();
  TimerEvent.register(new TimerProxy({}, {}));
  TimerEvent.sendImmediately('MASK_LANES', [mask]);
  return {
    finished,
    report(...args) { TimerEvent.sendImmediately('LANE_RESULT', args); }
  };
}

test('NewBold lane zero completes the heat exactly once after the last DNF', () => {
  const {report, finished} = heat(0b11101);
  report('3', '1.111');
  report('1', '3.333');
  report('0', '0.000');
  assert.equal(finished.length, 0);
  report('0', '0.000');
  assert.equal(finished.length, 1);
  report('0', '0.000');
  assert.deepEqual(finished, [{
    action: 'timer-message', message: 'FINISHED',
    lane1: '3.333', lane3: '1.111', lane4: '9.9999', lane5: '9.9999'
  }]);
});

test('a time for a masked lane is omitted from the finish message', () => {
  const {report, finished} = heat(0b101);
  report('A', '2.111');
  report('B', '2.222');
  assert.equal(finished.length, 0);
  report('C', '2.333');
  assert.deepEqual(finished, [{
    action: 'timer-message', message: 'FINISHED', lane1: '2.111', lane3: '2.333'
  }]);
});

test('Derby Magic places are sent unless ignore-place is enabled', () => {
  for (const ignorePlace of [false, true]) {
    const {report, finished} = heat(0b11, ignorePlace);
    report('1', '2.500', '"');
    report('2', '2.500', '!');
    assert.deepEqual(finished, [{
      action: 'timer-message', message: 'FINISHED', lane1: '2.500', lane2: '2.500',
      ...(ignorePlace ? {} : {place1: 2, place2: 1})
    }]);
  }
});
