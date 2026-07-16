import React, { useContext, useState } from 'react';
import { PlcContext } from '../store/PlcContext';

const LadderSidebar = () => {
  const { tags, addTag, deleteTag, reorderTags } = useContext(PlcContext);
  const [topHeight, setTopHeight] = useState(55);
  const [newTagName, setNewTagName] = useState('');
  const [newTagType, setNewTagType] = useState('BOOL');
  const [draggedTag, setDraggedTag] = useState(null);
  const [tagDropTarget, setTagDropTarget] = useState(null);
  const [movedTag, setMovedTag] = useState(null);
  
  // State untuk fitur tambahan
  const [sortBy, setSortBy] = useState('timeAsc'); 
  const [isBatchMode, setIsBatchMode] = useState(false);
  
  // State baru untuk mode Batch
  const [batchBaseName, setBatchBaseName] = useState('');
  const [batchCount, setBatchCount] = useState('');

  const handleDrag = (e) => {
    if (e.clientY > 100 && e.clientY < window.innerHeight - 100) {
      setTopHeight((e.clientY / window.innerHeight) * 100);
    }
  };

  const handleDragStart = (e, type, group) => {
    e.dataTransfer.setData('type', type);
    e.dataTransfer.setData('group', group);
  };

  const moveTag = (e, targetName) => {
    const sourceName = e.dataTransfer.getData('application/x-plc-tag');
    if (!sourceName || sourceName === targetName) return;
    e.preventDefault();
    reorderTags(sourceName, targetName);
    setMovedTag(sourceName);
    window.setTimeout(() => setMovedTag(null), 450);
    setDraggedTag(null);
    setTagDropTarget(null);
  };

  // Fungsi pembuat nama unik otomatis (jika ada duplikat)
  const generateUniqueName = (baseName, existingKeysSet) => {
    let name = baseName;
    let counter = 1;
    while (existingKeysSet.has(name)) {
      name = `${baseName} (${counter})`;
      counter++;
    }
    return name;
  };

  // Handler untuk tambah 1 Tag
  const handleAddTag = () => {
    const trimmedName = newTagName.trim();
    if (!trimmedName) return;
    
    const existingKeys = new Set(Object.keys(tags));
    const finalName = generateUniqueName(trimmedName, existingKeys);
    
    addTag(finalName, newTagType);
    setNewTagName('');
  };

  // Handler untuk tambah Batch Tag dengan format: Nama Tag + Angka (1 s/d Jumlah)
  const handleBatchAdd = () => {
    const baseName = batchBaseName.trim();
    const count = parseInt(batchCount, 10);
    
    // Validasi input
    if (!baseName || isNaN(count) || count <= 0) return;

    const currentKeys = new Set(Object.keys(tags));
    
    for (let i = 1; i <= count; i++) {
      const rawName = `${baseName} ${i}`;
      // Pastikan aman jika misalnya "SENSOR 1" sudah ada sebelumnya
      const finalName = generateUniqueName(rawName, currentKeys);
      currentKeys.add(finalName);
      addTag(finalName, newTagType);
    }
    
    // Reset input setelah berhasil
    setBatchBaseName('');
    setBatchCount('');
  };

  // Fungsi untuk mengurutkan tag sebelum di-render
  const getSortedTags = () => {
    const keys = Object.keys(tags);
    switch (sortBy) {
      case 'nameAsc': return [...keys].sort();
      case 'nameDesc': return [...keys].sort().reverse();
      case 'timeDesc': return [...keys].reverse();
      case 'timeAsc':
      default: return keys;
    }
  };

  const plcObjects = [
    { type: 'NO', label: 'Normally Open', symbol: '| |', group: 'contact' },
    { type: 'NC', label: 'Normally Closed', symbol: '|/|', group: 'contact' },
    { type: 'P', label: 'Positive Edge (P-Trig)', symbol: '|P|', group: 'contact' },
    { type: 'N', label: 'Negative Edge (N-Trig)', symbol: '|N|', group: 'contact' },
    { type: 'COMPARE', label: 'IN1, >, <, >=, <=, ==, IN2', symbol: 'CMP', group: 'input' },
    { type: 'MOVE', label: 'IN, OUT', symbol: 'MOV', group: 'output' },
    { type: 'ADD', label: 'IN1, IN2, OUT', symbol: 'ADD', group: 'output' },
    { type: 'SUB', label: 'IN1, IN2, OUT', symbol: 'SUB', group: 'output' },
    { type: 'MUL', label: 'IN1, IN2, OUT', symbol: 'MUL', group: 'output' },
    { type: 'DIV', label: 'IN1, IN2, OUT', symbol: 'DIV', group: 'output' },
    { type: 'CNT', label: 'Tag, Target, Reset', symbol: 'CNT', group: 'output' },
    { type: 'CNTR', label: 'Tag, Target, Down, Reset', symbol: 'CNTR', group: 'output' },
    { type: 'COIL', label: 'Output Coil', symbol: '( )', group: 'output' },
    { type: 'SET', label: 'Set (Latch)', symbol: '(S)', group: 'output' },
    { type: 'RESET', label: 'Reset (Unlatch)', symbol: '(R)', group: 'output' }
  ];

  return (
    <div className="w-72 bg-white border-r border-slate-300 flex flex-col h-full select-none shadow-[2px_0_10px_rgba(0,0,0,0.02)] z-10">
      <div style={{ height: `${topHeight}%` }} className="flex flex-col overflow-hidden">
        <div className="p-3 bg-slate-50 border-b border-slate-200 font-bold text-slate-800 text-sm uppercase tracking-wide">
          Ladder Objects
        </div>
        <div className="p-3 overflow-y-auto flex-1 grid grid-cols-1 gap-2">
          {plcObjects.map((obj, i) => (
            <div 
              key={i} draggable onDragStart={(e) => handleDragStart(e, obj.type, obj.group)}
              className="flex items-center gap-4 p-2 bg-white border border-slate-200 rounded hover:border-blue-500 hover:shadow-sm cursor-grab transition-all">
              <span className="w-10 text-center text-lg font-bold text-blue-700">{obj.symbol}</span>
              <div className="flex flex-col">
                <span className="text-sm font-bold text-slate-700">{obj.type}</span>
                <span className="text-[10px] text-slate-500">{obj.label}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div 
        draggable onDrag={handleDrag}
        className="h-2 bg-slate-200 cursor-row-resize flex justify-center items-center hover:bg-blue-400 transition-colors">
        <div className="w-8 h-0.5 bg-slate-400"></div>
      </div>

      <div style={{ height: `${100 - topHeight}%` }} className="flex flex-col overflow-hidden bg-slate-50">
        <div className="p-3 bg-slate-50 border-b border-slate-200 font-bold text-slate-800 text-sm flex flex-col gap-2">
          <div className="flex justify-between items-center uppercase tracking-wide">
            <span>Tags Manager</span>
            <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-[10px]">{Object.keys(tags).length} Tags</span>
          </div>
          {/* Fitur Sorting */}
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="w-full text-xs p-1 border border-slate-300 rounded text-slate-600 bg-white font-normal">
            <option value="timeAsc">Sort: Time (Ascending)</option>
            <option value="timeDesc">Sort: Time (Descending)</option>
            <option value="nameAsc">Sort: Name (A-Z)</option>
            <option value="nameDesc">Sort: Name (Z-A)</option>
          </select>
        </div>

        <div className="p-3 overflow-y-auto flex-1">
          {/* Opsi Tipe Tag & Toggle Batch Mode */}
          <div className="flex justify-between items-center mb-2">
            <select value={newTagType} onChange={(e) => setNewTagType(e.target.value)} className="w-1/2 text-xs p-1.5 border border-slate-300 rounded font-semibold text-slate-700">
              <option>BOOL</option><option>INT</option><option>DINT</option><option>REAL</option><option>STRING</option>
            </select>
            <button 
              onClick={() => setIsBatchMode(!isBatchMode)} 
              className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-2 py-1 rounded border border-blue-200 transition-colors">
              {isBatchMode ? 'Switch to Single' : 'Batch Add Tags'}
            </button>
          </div>

          {/* Form Input (Single vs Batch) */}
          {isBatchMode ? (
            <div className="flex flex-col gap-2 mb-4">
              <div className="flex gap-2">
                <input 
                  type="text" 
                  placeholder="Base Name (e.g. SENSOR)" 
                  value={batchBaseName} 
                  onChange={(e) => setBatchBaseName(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === 'Enter' && handleBatchAdd()}
                  className="w-2/3 text-xs p-1.5 border border-slate-300 rounded focus:outline-none focus:border-blue-500 font-mono" 
                />
                <input 
                  type="number" 
                  placeholder="Qty" 
                  min="1"
                  value={batchCount} 
                  onChange={(e) => setBatchCount(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleBatchAdd()}
                  className="w-1/3 text-xs p-1.5 border border-slate-300 rounded focus:outline-none focus:border-blue-500 font-mono" 
                />
              </div>
              <button onClick={handleBatchAdd} className="w-full bg-blue-600 text-white rounded text-xs py-1.5 hover:bg-blue-700 font-bold transition-colors">
                Generate Tags
              </button>
            </div>
          ) : (
            <div className="flex gap-2 mb-4">
              <input 
                type="text" placeholder="New Tag..." 
                value={newTagName} 
                onChange={(e) => setNewTagName(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
                className="w-full text-xs p-1.5 border border-slate-300 rounded focus:outline-none focus:border-blue-500 font-mono" 
              />
              <button onClick={handleAddTag} className="px-3 bg-blue-600 text-white rounded text-lg font-bold hover:bg-blue-700 transition-colors">+</button>
            </div>
          )}
          
          {/* Table List Tags */}
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-300 text-slate-500">
                <th className="pb-1 w-7/12">Name</th>
                <th className="pb-1 w-3/12">Type</th>
                <th className="pb-1 w-2/12"></th>
              </tr>
            </thead>
            <tbody>
              {getSortedTags().map(tagName => (
                <tr
                  key={tagName}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('application/x-plc-tag', tagName);
                    setDraggedTag(tagName);
                  }}
                  onDragEnd={() => { setDraggedTag(null); setTagDropTarget(null); }}
                  onDragOver={(e) => {
                    if (Array.from(e.dataTransfer.types).includes('application/x-plc-tag')) {
                      e.preventDefault();
                      setTagDropTarget(tagName);
                    }
                  }}
                  onDragLeave={() => setTagDropTarget(current => current === tagName ? null : current)}
                  onDrop={(e) => moveTag(e, tagName)}
                  className={`border-b border-slate-200 cursor-grab transition-all duration-200
                    ${draggedTag === tagName ? 'opacity-40' : ''}
                    ${tagDropTarget === tagName ? 'bg-blue-100 -translate-y-0.5 ring-1 ring-blue-400' : ''}
                    ${movedTag === tagName ? 'animate-pulse' : ''}`}
                >
                  <td className="py-2 font-mono text-slate-700 flex items-center break-all">
                    <span className="text-slate-300 mr-1 cursor-move" title="Drag to reorder">⠿</span>
                    {tagName}
                  </td>
                  <td className="py-2 text-blue-600 font-semibold">{tags[tagName].type}</td>
                  <td className="py-2 text-right">
                    <button onClick={() => deleteTag(tagName)} className="text-red-400 hover:text-red-600 text-sm font-bold w-6 h-6 rounded hover:bg-red-50 transition-colors">×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default LadderSidebar;