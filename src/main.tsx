import {useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {MotionConfig} from 'motion/react';
import App from './App.tsx';
import './index.css';

function Startup(){
  useEffect(()=>{
    const splash=document.getElementById('crown-splash');
    if(!splash)return;
    splash.setAttribute('data-ready','');
    const timer=window.setTimeout(()=>splash.remove(),350);
    return ()=>window.clearTimeout(timer);
  },[]);
  return <MotionConfig reducedMotion="user"><App /></MotionConfig>;
}
createRoot(document.getElementById('root')!).render(<Startup />);
