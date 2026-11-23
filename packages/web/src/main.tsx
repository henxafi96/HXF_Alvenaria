import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './App';
import {ProtecaoErro} from './componentes/ProtecaoErro';
// fonte embutida (SIL OFL 1.1), para o programa funcionar sem internet
import '@fontsource-variable/saira/wdth.css';
// tema: Tailwind (utilidades) sobre o estilo.css (camada base)
import './tema.css';

createRoot(document.getElementById('raiz')!).render(<StrictMode><ProtecaoErro><App /></ProtecaoErro></StrictMode>);
