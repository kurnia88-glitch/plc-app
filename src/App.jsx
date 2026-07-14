import React from 'react';
import { PlcProvider } from './store/PlcContext';
import LadderSidebar from './components/LadderSidebar';
import LadderWorkspace from './components/LadderWorkspace';
import ControlPanel from './components/ControlPanel';

function App() {
  return (
    <PlcProvider>
      <div className="h-screen w-screen flex flex-col font-sans text-slate-800 overflow-hidden bg-white">
        {/* Header/Navbar */}
        <header className="h-14 border-b border-slate-200 flex items-center px-6 bg-white">
          <h1 className="text-lg font-bold text-slate-700 tracking-tight">
            <span className="text-blue-600">PLC</span> Simulator
          </h1>
        </header>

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