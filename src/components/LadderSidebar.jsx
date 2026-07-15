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
        <div className="p-3 bg-slate-50 border-b border-slate-200 font-bold text-slate-800 text-sm uppercase tracking-wide flex justify-between items-center">
          <span>Tags Manager</span>
          <span className="bg-blue-100 text-blue-700 px-2 py-0.5 rounded text-[10px]">{Object.keys(tags).length} Tags</span>
        </div>
        <div className="p-3 overflow-y-auto flex-1">
          <div className="flex gap-2 mb-2">
            <input 
              type="text" placeholder="New Tag..." value={newTagName} onChange={(e) => setNewTagName(e.target.value.toUpperCase())}
              className="w-full text-xs p-1.5 border border-slate-300 rounded focus:outline-none focus:border-blue-500" 
            />
            <button onClick={() => { addTag(newTagName, newTagType); setNewTagName(''); }} className="px-2 bg-blue-600 text-white rounded text-xs hover:bg-blue-700">+</button>
          </div>
          <select value={newTagType} onChange={(e) => setNewTagType(e.target.value)} className="w-full mb-4 text-xs p-1.5 border border-slate-300 rounded">
            <option>BOOL</option><option>INT</option><option>DINT</option><option>REAL</option><option>STRING</option>
          </select>
          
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
                  <td className="py-2 font-mono text-slate-700"><span className="text-slate-300 mr-1">⠿</span>{tagName}</td>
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