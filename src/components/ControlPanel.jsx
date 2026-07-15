import React, { useContext, useState, useEffect, useRef } from 'react';
import { PlcContext } from '../store/PlcContext';

// [Kode PanelWidget SAMA SEPERTI SEBELUMNYA]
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
    <div className="bg-white border border-slate-200 rounded p-4 flex flex-col items-center justify-between relative shadow-sm group hover:border-blue-300 transition-colors h-36 w-full pointer-events-none">
      {/* Tambahkan 'pointer-events-none' di anak container jika drag sering glitch */}
      <div className="pointer-events-auto w-full h-full flex flex-col items-center justify-between">
        <button 
          onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); removeWidget(widget.id); }} 
          className="absolute top-1.5 right-2 text-slate-300 hover:text-red-500 font-bold text-xs hidden group-hover:block z-10 cursor-pointer">
          ✕
        </button>
        
        <div className="text-[9px] font-black text-slate-400 mb-2 tracking-widest">{widget.type}</div>

        <div className="flex-1 flex items-center justify-center w-full">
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

        <select
          value={widget.tag || ""}
          onChange={(e) => bindTag(widget.id, e.target.value)}
          className="mt-3 text-[10px] font-mono font-bold text-center bg-slate-50 border border-slate-300 rounded p-1 outline-none w-full text-slate-700 focus:border-blue-500 cursor-pointer">
          <option value="" disabled>-- Assign Tag --</option>
          {Object.keys(tags).map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
    </div>
  );
};

// Komponen Utama Control Panel
const ControlPanel = () => {
  const [widgets, setWidgets] = useState([
    { id: 1, type: 'PB_NO', tag: '' },
    { id: 2, type: 'PB_NC', tag: '' },
    { id: 3, type: 'LAMP', tag: '' }
  ]);

  // Menggunakan useRef agar drag over tidak memicu re-render berat selain saat urutan berubah
  const dragItemIndex = useRef(null);
  const dragOverItemIndex = useRef(null);

  const addWidget = (type) => {
    setWidgets([...widgets, { id: Date.now(), type, tag: '' }]);
  };

  const removeWidget = (id) => {
    setWidgets(widgets.filter(w => w.id !== id));
  };

  const bindTag = (id, newTag) => {
    setWidgets(widgets.map(w => w.id === id ? { ...w, tag: newTag } : w));
  };

  // --- FUNGSI DRAG AND DROP DENGAN EFEK GESER REAL-TIME ---
  const handleDragStart = (e, index) => {
    dragItemIndex.current = index;
    e.dataTransfer.effectAllowed = 'move';
    
    // Memberikan efek semi-transparan pada elemen yang sedang ditarik
    setTimeout(() => {
      e.target.classList.add('opacity-40', 'scale-95');
    }, 0);
  };

  const handleDragEnter = (e, index) => {
    e.preventDefault();
    dragOverItemIndex.current = index;

    // Cek jika item digeser ke atas item lain yang berbeda
    if (dragItemIndex.current !== null && dragItemIndex.current !== dragOverItemIndex.current) {
      const updatedWidgets = [...widgets];
      const draggedItemContent = updatedWidgets[dragItemIndex.current];
      
      // Hapus item dari urutan lama
      updatedWidgets.splice(dragItemIndex.current, 1);
      // Sisipkan item ke urutan baru tempat cursor berada
      updatedWidgets.splice(dragOverItemIndex.current, 0, draggedItemContent);
      
      // Update state untuk render ulang (menggeser komponen lain)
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
              onDragOver={(e) => e.preventDefault()} // Wajib ditambahkan agar DragEnter jalan
              // Penambahan transisi CSS untuk animasi pergeseran
              className="cursor-move transition-all duration-300 ease-in-out transform origin-center"
              title="Drag to rearrange"
            >
              <PanelWidget 
                widget={widget} 
                removeWidget={removeWidget} 
                bindTag={bindTag} 
              />
            </div>
          ))}

        </div>
      </div>
    </div>
  );
};

export default ControlPanel;