import { createRoot } from 'react-dom/client';
import App from './app/App.tsx';
import { forgetOldSettings } from './app/lib/storage';
import './styles/index.css';

forgetOldSettings();
// iPhone nie zawsze słucha „touch-action”, więc gest powiększania blokujemy też tutaj
document.addEventListener('gesturestart', e => e.preventDefault());

createRoot(document.getElementById('root')!).render(<App />);
