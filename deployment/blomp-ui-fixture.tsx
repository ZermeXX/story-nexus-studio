import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CloudOutputSettings} from '../src/components/CloudOutputSettings';
import {DEFAULT_CLOUD_OUTPUT,type CloudOutput} from '../src/lib/cloudOutput';
import '../src/index.css';
function Fixture(){const [value,setValue]=useState<CloudOutput>({...DEFAULT_CLOUD_OUTPUT,provider:'blomp'});return <main className="mx-auto max-w-2xl p-3"><CloudOutputSettings value={value} onChange={setValue} token="" repo="ZermeXX/story-nexus-render" branch="main"/></main>}
createRoot(document.getElementById('root')!).render(<Fixture/>);
