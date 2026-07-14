import React, { useContext, useState, useEffect } from 'react';
import { PlcContext } from '../store/PlcContext';

// Komponen Sub-Widget untuk merender tombol/lampu/display secara dinamis
const PanelWidget = ({ widget, removeWidget, bindTag }) => {
  const { tags, updateTag } = useContext(PlcContext);
  
  // Mengambil nilai tag (bisa boolean, bisa angka)
  const tagValue = tags[widget.tag]?.value; 
  const [isToggled, setIsToggled] = useState(false);

  // Efek khusus untuk Push Button NC
  useEffect(() => {
    if (widget.type === 'PB_NC' && widget.tag) {
      updateTag(widget.tag, true);
    }
    return () => {
      if (widget.type === 'PB_NC' && widget.tag) {
        updateTag(widget.tag, false);
      }
    };
  }, [widget.tag]); 

  // Efek untuk Selector Switch
  useEffect(() => {
    if (widget.type === 'SELECTOR' && widget.tag) {
      updateTag(widget.tag, isToggled);
    }
  }, [isToggled, widget.tag]);

  // Handler Tombol Fisik
  const handleNCMouseDown = () => { if(widget.tag) updateTag(widget.tag, false); };
  const handleNCMouseUp = () => { if(widget.tag) updateTag(widget.tag, true); };
  
  const handleNOMouseDown = () => { if(widget.tag) updateTag(widget.tag, true); };
  const handleNOMouseUp = () => { if(widget.tag) updateTag(widget.tag, false); };

  // Fungsi untuk memformat tampilan Numeric
  const renderNumericValue = () => {
    if (tagValue === undefined) return '0000';
    if (typeof tagValue === 'boolean') return tagValue ? '0001' : '0000';
    return String(tagValue).padStart(4, '0'); // Menampilkan angka dengan 4 digit (misal: 0012)
  };

  return (
    <div className="bg-white border border-slate-200 rounded p-4 flex flex-col items-center justify-between relative shadow-sm group hover:border-blue-300 transition-colors h-36">
      
      <button 
        onClick={() => removeWidget(widget.id)} 
        className="absolute top-1.5 right-2 text-slate-300 hover:text-red-500 font-bold text-xs hidden group-hover:block z-10">
        ✕
      </button>
      
      <div className="text-[9px] font-black text-slate-400 mb-2 tracking-widest">{widget.type}</div>

      {/* RENDER BENTUK FISIK KOMPONEN */}
      <div className="flex-1 flex items-center justify-center w-full">
        
        {widget.type === 'PB_NO' && (
          <button 
            onMouseDown={handleNOMouseDown} onMouseUp={handleNOMouseUp} onMouseLeave={handleNOMouseUp}
            className="w-12 h-12 rounded-full bg-green-500 hover:bg-green-400 active:bg-green-600 active:scale-95 shadow-md border-2 border-green-700 transition-transform cursor-pointer">
          </button>
        )}
        
        {widget.type === 'PB_NC' && (
          <button 
            onMouseDown={handleNCMouseDown} onMouseUp={handleNCMouseUp} onMouseLeave={handleNCMouseUp}
            className="w-12 h-12 rounded-full bg-red-500 hover:bg-red-400 active:bg-red-600 active:scale-95 shadow-md border-2 border-red-700 transition-transform cursor-pointer flex justify-center items-center">
            <div className="w-4 h-4 rounded-full bg-red-700 opacity-50"></div>
          </button>
        )}
        
        {widget.type === 'SELECTOR' && (
          <div onClick={() => setIsToggled(!isToggled)} className={`w-14 h-7 rounded-full p-1 cursor-pointer transition-colors shadow-inner ${isToggled ? 'bg-blue-500' : 'bg-slate-300'}`}>
            <div className={`w-5 h-5 bg-white rounded-full shadow-md transform transition-transform ${isToggled ? 'translate-x-7' : ''}`}></div>
          </div>
        )}
        
        {widget.type === 'LAMP' && (
          <div className={`w-12 h-12 rounded-full border-4 transition-all duration-300 ${tagValue ? 'bg-yellow-400 border-yellow-200 shadow-[0_0_20px_rgba(250,204,21,0.8)]' : 'bg-slate-200 border-slate-300 shadow-inner'}`}>
          </div>
        )}

        {widget.type === 'NUMERIC' && (
          <div className="w-full px-1">
            <div className="bg-slate-900 border-2 border-slate-700 rounded p-2 shadow-inner flex justify-center items-center overflow-hidden">
              <span className={`font-mono text-lg tracking-widest font-bold ${tagValue === undefined ? 'text-slate-600' : 'text-green-400 drop-shadow-[0_0_5px_rgba(74,222,128,0.8)]'}`}>
                {renderNumericValue()}
              </span>
            </div>
          </div>
        )}

      </div>

      {/* DROPDOWN PEMILIHAN TAG */}
      <select
        value={widget.tag || ""}
        onChange={(e) => bindTag(widget.id, e.target.value)}
        className="mt-3 text-[10px] font-mono font-bold text-center bg-slate-50 border border-slate-300 rounded p-1 outline-none w-full text-slate-700 focus:border-blue-500 cursor-pointer">
        <option value="" disabled>-- Assign Tag --</option>
        {Object.keys(tags).map(t => <option key={t} value={t}>{t}</option>)}
      </select>
    </div>
  );
};


// Komponen Utama Control Panel
const ControlPanel = () => {
  // Widget default 
  const [widgets, setWidgets] = useState([
    { id: 1, type: 'PB_NO', tag: '' },
    { id: 2, type: 'LAMP', tag: '' }
  ]);

  const addWidget = (type) => {
    setWidgets([...widgets, { id: Date.now(), type, tag: '' }]);
  };

  const removeWidget = (id) => {
    setWidgets(widgets.filter(w => w.id !== id));
  };

  const bindTag = (id, newTag) => {
    setWidgets(widgets.map(w => w.id === id ? { ...w, tag: newTag } : w));
  };

  return (
    <div className="w-[350px] border-l border-slate-200 flex flex-col bg-white">
      
      {/* Header Panel */}
      <div className="p-4 border-b border-slate-200 bg-slate-800 flex justify-between items-center z-20 shadow-md">
        <h3 className="font-extrabold text-slate-100 text-sm tracking-widest">CONTROL PANEL</h3>
      </div>

      {/* Toolbar Penambahan Komponen */}
      <div className="p-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 gap-2 shadow-sm z-10 relative">
        <button onClick={() => addWidget('PB_NO')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-green-50 hover:text-green-700 transition-colors">+ NO Button</button>
        <button onClick={() => addWidget('PB_NC')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-red-50 hover:text-red-700 transition-colors">+ NC Button</button>
        <button onClick={() => addWidget('SELECTOR')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-blue-50 hover:text-blue-700 transition-colors">+ Selector</button>
        <button onClick={() => addWidget('LAMP')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-yellow-50 hover:text-yellow-700 transition-colors">+ Indicator Lamp</button>
        <button onClick={() => addWidget('NUMERIC')} className="text-[10px] font-bold px-2 py-1.5 bg-white border border-slate-300 rounded shadow-sm hover:bg-slate-100 transition-colors col-span-2">+ Numeric Display</button>
      </div>
      
      {/* Area Kerja Dinamis (Trainer Board) */}
      <div className="flex-1 hmi-grid p-4 overflow-y-auto">
        <div className="grid grid-cols-2 gap-4">
          
          {widgets.map(widget => (
            <PanelWidget 
              key={widget.id} 
              widget={widget} 
              removeWidget={removeWidget} 
              bindTag={bindTag} 
            />
          ))}

          {widgets.length === 0 && (
            <div className="col-span-2 text-center text-xs text-slate-400 mt-10 bg-white p-4 border border-dashed border-slate-300 rounded shadow-sm">
              Panel kosong. Tambahkan komponen dari menu di atas.
            </div>
          )}

        </div>
      </div>
    </div>
  );
};

export default ControlPanel;