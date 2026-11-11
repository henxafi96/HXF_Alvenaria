import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './App';
import {ProtecaoErro} from './componentes/ProtecaoErro';
import './estilo.css';

createRoot(document.getElementById('raiz')!).render(<StrictMode><ProtecaoErro><App /></ProtecaoErro></StrictMode>);
