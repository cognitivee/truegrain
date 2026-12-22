import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { jsx, jsxs } from 'react/jsx-runtime';
import ts from 'typescript';

const native = Object.fromEntries(
  ['Pressable', 'ScrollView', 'Text', 'View'].map((name) => [name, name]),
);
native.StyleSheet = { create: (style) => style };
const theme = { colors: {}, control: {}, spacing: {}, typography: {} };

function loadComponent(name) {
  const source = readFileSync(new URL(`../../src/components/${name}.tsx`, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const modules = {
    'react/jsx-runtime': { jsx, jsxs },
    'react-native': native,
    '@/theme': theme,
    'phosphor-react-native': { Camera: 'Camera', CaretLeft: 'CaretLeft', GridNine: 'GridNine' },
    '@/components/IconButton': { IconButton: 'IconButton' },
  };
  const exports = {};
  new Function('require', 'exports', compiled)((key) => {
    assert.ok(Object.hasOwn(modules, key), `Unexpected component import: ${key}`);
    return modules[key];
  }, exports);
  return exports[name];
}

function nodes(element) {
  if (Array.isArray(element)) return element.flatMap(nodes);
  if (!element?.props) return [];
  return [element, ...nodes(element.props.children)];
}

test('lens selector is hidden for a single rear input and marks selected options accessibly', () => {
  const LensSelector = loadComponent('LensSelector');
  const first = { id: '0', label: 'Rear 1 auto' };
  const second = { id: '2', label: 'Rear 2' };
  let selected;
  const props = {
    selectedId: '0',
    disabled: false,
    onSelect: (id) => {
      selected = id;
    },
  };
  assert.equal(LensSelector({ ...props, options: [first] }), null);
  const buttons = nodes(LensSelector({ ...props, options: [first, second] })).filter(
    (node) => node.props.accessibilityRole === 'radio',
  );
  assert.deepEqual(
    buttons.map((button) => button.props.accessibilityState.checked),
    [true, false],
  );
  buttons[1].props.onPress();
  assert.equal(selected, '2');
  assert.ok(
    nodes(LensSelector({ ...props, disabled: true, options: [first, second] }))
      .filter((node) => node.type === 'Pressable')
      .every((node) => node.props.disabled),
  );
});

test('HDR toolbar exposes negotiated, pending and hardware-only modes accessibly', () => {
  const Toolbar = loadComponent('TopToolbar');
  const controls = {
    gridEnabled: true,
    hdrLocked: false,
    nativeCameraBusy: false,
    nativeCameraDisabled: false,
  };
  const unsupported = Toolbar({
    ...controls,
    hdr: { label: 'Scene HDR', status: 'Unavailable in app', canToggle: false },
  });
  assert.ok(
    nodes(unsupported).some(
      (node) => node.props.accessibilityLabel === 'Scene HDR, Unavailable in app',
    ),
  );
  assert.equal(
    nodes(unsupported).some((node) => node.props.accessibilityRole === 'switch'),
    false,
  );
  for (const [status, checked, busy] of [
    ['Configured', true, false],
    ['Applying…', false, true],
    ['Inactive', false, false],
  ]) {
    const toolbar = Toolbar({ ...controls, hdr: { label: 'Ultra HDR', status, canToggle: true } });
    const toggle = nodes(toolbar).find((node) => node.props.accessibilityRole === 'switch');
    assert.deepEqual(toggle.props.accessibilityState, { checked, disabled: false, busy });
  }
});
