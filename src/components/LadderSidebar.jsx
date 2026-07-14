import React, { useContext, useState } from 'react';
import { PlcContext } from '../store/PlcContext';

const LadderSidebar = () => {
  const { tags, addTag, deleteTag } = useContext(PlcContext);
  const [topHeight, setTopHeight] = useState(55); // Persentase tinggi panel atas
  const [newTagName, setNewTagName] = useState('');

  const handleDrag = (e) => {
    if (e.clientY > 100 && e.clientY < window.innerHeight - 100) {
      setTopHeight((e.clientY / window.innerHeight) * 100);
    }
  };

  const handleDragStart = (e, type, group) => {
    e.dataTransfer.setData('type', type);
    e.dataTransfer.setData('group', group); // 'contact' atau 'output'
  };

  const plcObjects = [
    { type: 'NO', label: 'Normally Open', symbol: '| |', group: 'contact' },
    { type: 'NC', label: 'Normally Closed', symbol: '|/|', group: 'contact' },
    { type: 'TON', label: 'Timer On-Delay', symbol: 'TON', group: 'contact' },
    { type: 'CTU', label: 'Counter Up', symbol: 'CTU', group: 'contact' },
    { type: 'COIL', label: 'Output Coil', symbol: '( )', group: 'output' },
    { type: 'SET', label: 'Set (Latch)', symbol: '(S)', group: 'output' },
    { type: 'RESET', label: 'Reset (Unlatch)', symbol: '(R)', group: 'output' }
  ];

  return (
    <div className="w-72 bg-white border-r border-slate-300 flex flex-col h-full select-none shadow-[2px_0_10px_rgba(0,0,0,0.02)] z-10">
      
      {/* AREA 1: PLC OBJECTS */}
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

      {/* DRAG HANDLE (RESIZABLE BAR) */}
      <div 
        draggable onDrag={handleDrag}
        className="h-2 bg-slate-200 cursor-row-resize flex justify-center items-center hover:bg-blue-400 transition-colors">
        <div className="w-8 h-0.5 bg-slate-400"></div>
      </div>

      {/* AREA 2: TAG MANAGER */}
      <div style={{ height: `${100 - topHeight}%` }} className="flex flex-col overflow-hidden bg-slate-50">
        <div className="p-3 border-b border-slate-200 font-bold text-slate-800 text-sm uppercase tracking-wide flex justify-between items-center">
          <span>Tags Manager</span>
          <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-[10px]">{Object.keys(tags).length} Tags</span>
        </div>
        <div className="p-3 overflow-y-auto flex-1">
          <div className="flex gap-2 mb-4">
            <input 
              type="text" placeholder="New Tag..." value={newTagName} onChange={(e) => setNewTagName(e.target.value.toUpperCase())}
              className="w-full text-xs p-1.5 border border-slate-300 rounded focus:outline-none focus:border-blue-500" 
            />
            <button onClick={() => { addTag(newTagName); setNewTagName(''); }} className="px-2 bg-blue-600 text-white rounded text-xs hover:bg-blue-700">+</button>
          </div>
          
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-300 text-slate-500">
                <th className="pb-1">Name</th>
                <th className="pb-1">Type</th>
                <th className="pb-1"></th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(tags).map(tagName => (
                <tr key={tagName} className="border-b border-slate-200">
                  <td className="py-2 font-mono text-slate-700">{tagName}</td>
                  <td className="py-2 text-blue-600">{tags[tagName].type}</td>
                  <td className="py-2 text-right">
                    <button onClick={() => deleteTag(tagName)} className="text-red-400 hover:text-red-600">×</button>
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