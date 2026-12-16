import React from 'react';
import {createRoot} from 'react-dom/client';
import {BlompUploadPanel} from '../src/components/BlompUploadPanel';
import {createLoopbackUploadMock} from '../src/lib/blompLoopbackClient';
import {installBrowserEgress} from '../src/lib/v11/browser-egress';
installBrowserEgress();
createRoot(document.getElementById('root')!).render(<BlompUploadPanel testTransport={createLoopbackUploadMock()}/>);
