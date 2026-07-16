import React, { useContext, useState, useEffect, useRef } from 'react';
import { PlcContext } from '../store/PlcContext';

// --- KOMPONEN PANEL WIDGET ---
const PanelWidget = ({ widget, removeWidget, bindTag }) => {
  const { tags, updateTag } = useContext(PlcContext);
  const tagValue = tags[widget.tag]?.value; 
  const [isToggled, setIsToggled] = useState(false);

  useEffect(() => {
    if (widget.type === 'PB_NC' && widget.tag) updateTag(widget.tag, true);
    return () => { if (widget.type === 'PB_NC' && widget.tag) updateTag(widget.tag, false); };
  }, [widget.tag]); 

  useEffect(() => {
    if (widget.type === 'SELECTOR' && widget.tag) updateTag(widget.tag, isToggled);
  }, [isToggled, widget.tag]);

  const handleNCMouseDown = () => { if(widget.tag) updateTag(widget.tag, false); };
  const handleNCMouseUp = () => { if(widget.tag) updateTag(widget.tag, true); };
  const handleNOMouseDown = () => { if(widget.tag) updateTag(widget.tag, true); };
  const handleNOMouseUp = () => { if(widget.tag) updateTag(widget.tag, false); };

  const renderNumericValue = () => {
    if (tagValue === undefined) return '0000';
    if (typeof tagValue === 'boolean') return tagValue ? '0001' : '0000';
    return String(tagValue).padStart(4, '0');
  };

  return (
    // Dihapus pointer-events-none agar hover dan klik lebih natural
    <div className="bg-white border border-slate-200 rounded p-4 flex flex-col items-center justify-between relative shadow-sm group hover:border-blue-300 transition-colors h-36 w-full">
      
      {/* Tombol Silang: Ditambahkan class 'no-drag' dan hitbox (padding) diperbesar */}
      <button 
        onClick={() => removeWidget(widget.id)} 
        className="no-drag absolute top-1 right-1 p-2 text-slate-300 hover:text-red-500 font-bold text-xs hidden group-hover:block z-20 cursor-pointer">
        ✕
      </button>
      
      <div className="text-[9px] font-black text-slate-400 mb-2 tracking-widest">{widget.type}</div>

      {/* Area Interaktif HMI: Ditambahkan class 'no-drag' */}
      <div className="no-drag flex-1 flex items-center justify-center w-full">
        {widget.type === 'PB_NO' && (
          <button onMouseDown={handleNOMouseDown} onMouseUp={handleNOMouseUp} onMouseLeave={handleNOMouseUp} className="w-12 h-12 rounded-full bg-green-500 hover:bg-green-400 active:bg-green-600 active:scale-95 shadow-md border-2 border-green-700 transition-transform cursor-pointer"></button>
        )}
        {widget.type === 'PB_NC' && (
          <button onMouseDown={handleNCMouseDown} onMouseUp={handleNCMouseUp} onMouseLeave={handleNCMouseUp} className="w-12 h-12 rounded-full bg-red-500 hover:bg-red-400 active:bg-red-600 active:scale-95 shadow-md border-2 border-red-700 transition-transform cursor-pointer flex justify-center items-center">
            <div className="w-4 h-4 rounded-full bg-red-700 opacity-50"></div>
          </button>
        )}
        {widget.type === 'SELECTOR' && (
          <div onClick={() => setIsToggled(!isToggled)} className={`w-14 h-7 rounded-full p-1 cursor-pointer transition-colors shadow-inner ${isToggled ? 'bg-blue-500' : 'bg-slate-300'}`}>
            <div className={`w-5 h-5 bg-white rounded-full shadow-md transform transition-transform ${isToggled ? 'translate-x-7' : ''}`}></div>
          </div>
        )}
        {widget.type === 'LAMP' && (
          <div className={`w-12 h-12 rounded-full border-4 transition-all duration-300 ${tagValue ? 'bg-yellow-400 border-yellow-200 shadow-[0_0_20px_rgba(250,204,21,0.8)]' : 'bg-slate-200 border-slate-300 shadow-inner'}`}></div>
        )}
        {widget.type === 'NUMERIC' && (
          <div className="w-full px-1">
            <div className="bg-slate-900 border-2 border-slate-700 rounded p-2 shadow-inner flex justify-center items-center overflow-hidden">
              <span className={`font-mono text-lg tracking-widest font-bold ${tagValue === undefined ? 'text-slate-600' : 'text-green-400 drop-shadow-[0_0_5px_rgba(74,222,128,0.8)]'}`}>{renderNumericValue()}</span>
            </div>
          </div>
        )}
      </div>

      {/* Dropdown Tag: Ditambahkan class 'no-drag' */}
      <select
        value={widget.tag || ""}
        onChange={(e) => bindTag(widget.id, e.target.value)}
        className="no-drag mt-3 text-[10px] font-mono font-bold text-center bg-slate-50 border border-slate-300 rounded p-1 outline-none w-full text-slate-700 focus:border-blue-500 cursor-pointer">
        <option value="" disabled>-- Assign Tag --</option>
        {Object.keys(tags).map(t => <option key={t} value={t}>{t}</option>)}
      </select>
    </div>
  );
};

// --- KOMPONEN CONTROL PANEL ---
const ControlPanel = () => {
  // Ambil widgets dan setWidgets dari Context, bukan useState lokal lagi
  const { widgets, setWidgets } = useContext(PlcContext);

  const dragItemIndex = useRef(null);
  const dragOverItemIndex = useRef(null);

  const addWidget = (type) => setWidgets([...widgets, { id: Date.now(), type, tag: '' }]);
  const removeWidget = (id) => setWidgets(widgets.filter(w => w.id !== id));
  const bindTag = (id, newTag) => setWidgets(widgets.map(w => w.id === id ? { ...w, tag: newTag } : w));

  const handleDragStart = (e, index) => {
    if (e.target.closest('.no-drag')) {
      e.preventDefault();
      return;
    }
    dragItemIndex.current = index;
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => { e.target.classList.add('opacity-40', 'scale-95'); }, 0);
  };

  const handleDragEnter = (e, index) => {
    e.preventDefault();
    dragOverItemIndex.current = index;

    if (dragItemIndex.current !== null && dragItemIndex.current !== dragOverItemIndex.current) {
      const updatedWidgets = [...widgets];
      const draggedItemContent = updatedWidgets[dragItemIndex.current];
      updatedWidgets.splice(dragItemIndex.current, 1);
      updatedWidgets.splice(dragOverItemIndex.current, 0, draggedItemContent);
      dragItemIndex.current = dragOverItemIndex.current;
      setWidgets(updatedWidgets);
    }
  };

  const handleDragEnd = (e) => {
    e.target.classList.remove('opacity-40', 'scale-95');
    dragItemIndex.current = null;
    dragOverItemIndex.current = null;
  };

  return (
    <div className="w-[350px] border-l border-slate-200 flex flex-col bg-white">
      <div className="p-3 bg-slate-50 border-b border-slate-200 flex justify-between items-center z-20">
        <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wide">CONTROL PANEL</h3>
      </div>

      <div className="p-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 gap-2 shadow-sm z-10 relative">
        <button onClick={() => addWidget('PB_NO')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-green-50 hover:text-green-700 transition-colors">+ NO Button</button>
        <button onClick={() => addWidget('PB_NC')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-red-50 hover:text-red-700 transition-colors">+ NC Button</button>
        <button onClick={() => addWidget('SELECTOR')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-blue-50 hover:text-blue-700 transition-colors">+ Selector</button>
        <button onClick={() => addWidget('LAMP')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-yellow-50 hover:text-yellow-700 transition-colors">+ Indicator Lamp</button>
        <button onClick={() => addWidget('NUMERIC')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-slate-100 transition-colors col-span-2">+ Numeric Display</button>
      </div>
      
      <div className="flex-1 hmi-grid p-4 overflow-y-auto">
        <div className="grid grid-cols-2 gap-4">
          {widgets.map((widget, index) => (
            <div 
              key={widget.id}
              draggable
              onDragStart={(e) => handleDragStart(e, index)}
              onDragEnter={(e) => handleDragEnter(e, index)}
              onDragEnd={handleDragEnd}
              onDragOver={(e) => e.preventDefault()}
              className="cursor-move transition-all duration-300 ease-in-out transform origin-center"
              title="Drag empty space to rearrange"
            >
              <PanelWidget widget={widget} removeWidget={removeWidget} bindTag={bindTag} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ControlPanel;