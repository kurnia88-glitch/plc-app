import React, { useContext, useState, useRef, useEffect } from 'react';
import { PlcContext } from '../store/PlcContext';

const AppHeader = () => {
  const { rungs, tags, setTags, setHistory, widgets, setWidgets } = useContext(PlcContext);
  const [projectName, setProjectName] = useState("Untitled Project");
  const fileInputRef = useRef(null);

  // ================= FITUR UNSAVED CHANGES WARNING =================
  const currentStateRef = useRef({});
  const lastSavedStateRef = useRef("");

  // 1. Selalu rekam status terbaru dari project secara real-time
  useEffect(() => {
    currentStateRef.current = { projectName, tags, rungs, widgets };
  }, [projectName, tags, rungs, widgets]);

  // 2. Set status awal saat aplikasi pertama kali dimuat
  useEffect(() => {
    lastSavedStateRef.current = JSON.stringify(currentStateRef.current);
  }, []);

  // 3. Pasang peringatan sebelum browser di-refresh / ditutup
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      const currentStateStr = JSON.stringify(currentStateRef.current);
      // Jika state saat ini berbeda dengan state terakhir yang di-save
      if (currentStateStr !== lastSavedStateRef.current) {
        e.preventDefault();
        // Browser modern menggunakan return value ini untuk memicu dialog bawaan "Leave Site?"
        e.returnValue = "You have unsaved changes. Are you sure you want to leave?";
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);


  // ================= FITUR SAVE & LOAD =================
  const saveToLocalStorage = () => {
    const dataToSave = { projectName, tags, rungs, widgets };
    const dataString = JSON.stringify(dataToSave);
    
    localStorage.setItem('plc_ladder_diagram', dataString);
    lastSavedStateRef.current = dataString; // Update rekaman status save terakhir
    
    alert(`Project "${projectName}" saved to browser successfully!`);
  };

  const loadFromLocalStorage = () => {
    const savedData = localStorage.getItem('plc_ladder_diagram');
    if (!savedData) {
      alert("No saved project found in the browser.");
      return;
    }
    try {
      const parsed = JSON.parse(savedData);
      if (parsed.projectName) setProjectName(parsed.projectName);
      if (parsed.tags) setTags(parsed.tags);
      if (parsed.rungs) setHistory({ past: [], present: parsed.rungs, future: [] });
      if (parsed.widgets) setWidgets(parsed.widgets);
      
      lastSavedStateRef.current = savedData; // Update rekaman status save terakhir
      alert(`Project "${parsed.projectName || 'Untitled'}" loaded successfully!`);
    } catch (error) {
      alert("Failed to load project: Invalid format.");
    }
  };

  const exportToJsonFile = () => {
    const dataToSave = { projectName, tags, rungs, widgets };
    const dataString = JSON.stringify(dataToSave, null, 2);
    
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(dataString);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `${projectName.replace(/\s+/g, '_')}_ladder.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    lastSavedStateRef.current = JSON.stringify(dataToSave); // Export dianggap sebagai aksi Save
  };

  const handleImportJson = (e) => {
    const fileReader = new FileReader();
    const file = e.target.files[0];
    if (!file) return;

    fileReader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (parsed.projectName) setProjectName(parsed.projectName);
        if (parsed.tags) setTags(parsed.tags);
        if (parsed.rungs) setHistory({ past: [], present: parsed.rungs, future: [] });
        if (parsed.widgets) setWidgets(parsed.widgets);
        
        // Hapus indentasi spasi/newline bawaan file JSON saat disimpan ke variabel string state
        lastSavedStateRef.current = JSON.stringify(parsed); 
        
        alert(`File "${file.name}" imported successfully!`);
      } catch (err) {
        alert("Failed to read JSON file. Please ensure the format is correct.");
      }
    };
    fileReader.readAsText(file);
    e.target.value = "";
  };

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0 z-[200] select-none w-full">
      <div className="flex items-center gap-6">
        <h1 className="text-lg font-bold text-slate-700 tracking-tight">
          <span className="text-blue-600">PLC</span> Simulator
        </h1>
        <input
          type="text"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          className="bg-slate-50 text-slate-800 font-medium text-sm px-3 py-1.5 rounded border border-slate-300 focus:bg-white focus:border-blue-500 focus:outline-none transition w-48 sm:w-64"
          placeholder="Project Name..."
        />
      </div>

      <div className="flex items-center gap-2">
        {/* Kelompok Aksi Local Browser */}
        <button 
          onClick={saveToLocalStorage}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-3.5 py-1.5 rounded shadow-sm transition flex items-center gap-1.5 active:scale-95"
        >
          Save Browser
        </button>
        <button 
          onClick={loadFromLocalStorage}
          className="bg-white hover:bg-slate-50 text-slate-600 border border-slate-300 font-bold text-xs px-3.5 py-1.5 rounded shadow-sm transition flex items-center gap-1.5 active:scale-95"
        >
          Load Browser
        </button>

        <div className="h-5 w-[1px] bg-slate-200 mx-2 hidden sm:block"></div>

        {/* Kelompok Aksi File JSON */}
        <button 
          onClick={exportToJsonFile}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3.5 py-1.5 rounded shadow-sm transition flex items-center gap-1.5 active:scale-95"
        >
          Export JSON
        </button>
        <button 
          onClick={() => fileInputRef.current?.click()}
          className="bg-white hover:bg-slate-50 text-slate-600 border border-slate-300 font-bold text-xs px-3.5 py-1.5 rounded shadow-sm transition flex items-center gap-1.5 active:scale-95"
        >
          Import JSON
        </button>
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleImportJson} 
          accept=".json" 
          className="hidden" 
        />
      </div>
    </header>
  );
};

export default AppHeader;