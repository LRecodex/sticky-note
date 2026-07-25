'use strict';

// Wraps the pure PNG glyph (see png.js) in a nativeImage for the tray & windows,
// so the project ships with no binary assets checked in.

const { nativeImage } = require('electron');
const { buildPng } = require('./png');

let _tray = null;
let _app = null;

function getTrayIcon() {
  if (!_tray) _tray = nativeImage.createFromBuffer(buildPng(32));
  return _tray;
}

function getAppIcon() {
  if (!_app) _app = nativeImage.createFromBuffer(buildPng(256));
  return _app;
}

module.exports = { getTrayIcon, getAppIcon };
