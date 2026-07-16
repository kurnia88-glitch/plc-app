import React, { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { executeScan } from '../engine/solver'; // Pastikan path ini sesuai dengan lokasimu!

export const PlcContext = createContext();

const defaultValueFor = (type) => {
  if (type === 'BOOL') return false;
  if (type === 'STRING') return '';
  return 0;
};

// Helper untuk mencegah render ulang berlebih jika state PLC tidak berubah
const structurallyEqual = (left, right) => JSON.stringify(left) === JSON.stringify(right);

export const PlcProvider = ({ children }) => {
  const [tags, setTags] = useState({
    PB_1: { type: 'BOOL', value: false },
    PB_2: { type: 'BOOL', value: false },
    LAMP_1: { type: 'BOOL', value: false },
    DATA: { type: 'INT', value: 0 }
  });

  const [widgets, setWidgets] = useState([
    { id: 1, type: 'PB_NO', tag: '' },
    { id: 2, type: 'PB_NC', tag: '' },
    { id: 3, type: 'LAMP', tag: '' }
  ]);
  
  // STATE HISTORY BARU UNTUK UNDO/REDO
  const [history, setHistory] = useState({
    past: [],
    present: [{ id: 'rung1', elements: [], output: null }],
    future: []
  });

  const [powerMap, setPowerMap] = useState({ elements: {}, wires: {}, outputs: {}, branchIn: {} });
  const [warnings, setWarnings] = useState({ missingTags: [], invalidInstructions: [], typeMismatches: [] });
  const [counters, setCounters] = useState({});
  
  const scanMemory = useRef({ edges: {}, counters: {} });

  // Referensi rung sekarang selalu mengambil dari present (kondisi saat ini)
  const rungs = history.present;

  // Modifikasi setRungs untuk merekam histori setiap kali dipanggil
  const setRungs = useCallback((action) => {
    setHistory(prev => {
      const nextRungs = typeof action === 'function' ? action(prev.present) : action;
      if (structurallyEqual(prev.present, nextRungs)) return prev;
      
      const newPast = [...prev.past, prev.present];
      if (newPast.length > 50) newPast.shift(); // Maksimal 50 langkah undo
      
      return {
        past: newPast,
        present: nextRungs,
        future: [] // Reset future jika ada aksi baru
      };
    });
  }, []);

  // FUNGSI UNDO
  const undo = useCallback(() => {
    setHistory(prev => {
      if (prev.past.length === 0) return prev;
      const newPast = [...prev.past];
      const newPresent = newPast.pop();
      return {
        past: newPast,
        present: newPresent,
        future: [prev.present, ...prev.future]
      };
    });
  }, []);

  // FUNGSI REDO
  const redo = useCallback(() => {
    setHistory(prev => {
      if (prev.future.length === 0) return prev;
      const newFuture = [...prev.future];
      const newPresent = newFuture.shift();
      return {
        past: [...prev.past, prev.present],
        present: newPresent,
        future: newFuture
      };
    });
  }, []);

  const scan = useCallback(() => {
    setTags(currentTags => {
      const result = executeScan(rungs, currentTags, scanMemory.current);
      scanMemory.current = result.memory;
      setPowerMap(current => structurallyEqual(current, result.powerMap) ? current : result.powerMap);
      setWarnings(current => structurallyEqual(current, result.warnings) ? current : result.warnings);
      setCounters(current => structurallyEqual(current, result.memory.counters) ? current : result.memory.counters);
      return structurallyEqual(currentTags, result.updatedTags) ? currentTags : result.updatedTags;
    });
  }, [rungs]);

  useEffect(() => {
    const timer = setInterval(scan, 50);
    return () => clearInterval(timer);
  }, [scan]);

  const addTag = (name, type) => {
    const normalizedName = name.trim().toUpperCase();
    if (!normalizedName) return;
    setTags(previous => previous[normalizedName] ? previous : {
      ...previous,
      [normalizedName]: { type, value: defaultValueFor(type) }
    });
  };

  const deleteTag = (name) => setTags(previous => {
    const next = { ...previous };
    delete next[name];
    return next;
  });

  const reorderTags = (sourceName, targetName) => setTags(previous => {
    if (!previous[sourceName] || !previous[targetName] || sourceName === targetName) return previous;
    const names = Object.keys(previous);
    const sourceIndex = names.indexOf(sourceName);
    const targetIndex = names.indexOf(targetName);
    names.splice(sourceIndex, 1);
    names.splice(sourceIndex < targetIndex ? targetIndex - 1 : targetIndex, 0, sourceName);
    return Object.fromEntries(names.map(name => [name, previous[name]]));
  });

  const updateTag = (name, value) => setTags(previous => {
    if (!previous[name]) return previous;
    const type = previous[name].type;
    const normalized = type === 'BOOL' ? Boolean(value) : type === 'STRING' ? String(value ?? '') : Number(value) || 0;
    return Object.is(previous[name].value, normalized) ? previous : {
      ...previous, [name]: { ...previous[name], value: normalized }
    };
  });

  return (
    <PlcContext.Provider value={{
      tags,setTags, addTag, deleteTag, reorderTags, updateTag,
      rungs, setRungs, 
      widgets, setWidgets,
      undo, redo, canUndo: history.past.length > 0,setHistory, canRedo: history.future.length > 0,
      powerMap, warnings, counters
    }}>
      {children}
    </PlcContext.Provider>
  );
};