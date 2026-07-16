import React from 'react';
import { PlcProvider } from './store/PlcContext';
import AppHeader from './components/AppHeader'; // Import header baru
import LadderSidebar from './components/LadderSidebar';
import LadderWorkspace from './components/LadderWorkspace';
import ControlPanel from './components/ControlPanel';

function App() {
  return (
    <PlcProvider>
      <div className="h-screen w-screen flex flex-col font-sans text-slate-800 overflow-hidden bg-white">
        
        {/* Header/Navbar Utama yang baru */}
        <AppHeader />

        {/* Main Content Area */}
        <div className="flex-1 flex overflow-hidden">
          <LadderSidebar />
          <LadderWorkspace />
          <ControlPanel />
        </div>
      </div>
    </PlcProvider>
  );
}

export default App;