'use strict';
importScripts('/connect-engine.js');
self.onmessage = ({ data }) => self.postMessage(Connect.choose(data.board, 2, data.difficulty));
