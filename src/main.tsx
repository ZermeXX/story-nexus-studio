import {useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installBrowserEgress} from './lib/v11/browser-egress';
installBrowserEgress();

function Startup(){
  useEffect(()=>{
    const splash=document.getElementById('crown-splash');
    if(!splash)return;
    splash.setAttribute('data-ready','');
    const timer=window.setTimeout(()=>splash.remove(),350);
    return ()=>window.clearTimeout(timer);
  },[]);
  return <App />;
}
createRoot(document.getElementById('root')!).render(<Startup />);
