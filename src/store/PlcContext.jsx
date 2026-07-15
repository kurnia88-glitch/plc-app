import React, { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { executeScan } from '../engine/solver'; // Sesuaikan lokasi impor jika beda path!

export const PlcContext = createContext();

const defaultValueFor = (type) => {
  if (type === 'BOOL') return false;
  if (type === 'STRING') return '';
  return 0;
};

const structurallyEqual = (left, right) => JSON.stringify(left) === JSON.stringify(right);

export const PlcProvider = ({ children }) => {
  const [tags, setTags] = useState({
    PB_1: { type: 'BOOL', value: false },
    PB_2: { type: 'BOOL', value: false },
    LAMP_1: { type: 'BOOL', value: false },
    DATA: { type: 'INT', value: 0 }
  });
  
  const [rungs, setRungs] = useState([{ id: 'rung1', elements: [], output: null }]);
  const [powerMap, setPowerMap] = useState({ elements: {}, wires: {}, outputs: {}, branchIn: {} });
  const [warnings, setWarnings] = useState({ missingTags: [], typeMismatches: [], invalidInstructions: [] });
  const [counters, setCounters] = useState({});
  
  const scanMemory = useRef({ edges: {}, counters: {} });

  const scan = useCallback(() => {
    setTags(currentTags => {
      // Panggil solver
      const result = executeScan(rungs, currentTags, scanMemory.current);
      
      // Update memory & state penunjang (power/warnings)
      scanMemory.current = result.memory;
      setPowerMap(current => structurallyEqual(current, result.powerMap) ? current : result.powerMap);
      setWarnings(current => structurallyEqual(current, result.warnings) ? current : result.warnings);
      setCounters(current => structurallyEqual(current, result.memory.counters) ? current : { ...result.memory.counters });
      
      // Kembalikan objek tags baru jika ada perubahan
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
      tags,
      counters,
      addTag, deleteTag, reorderTags, updateTag,
      rungs, setRungs,
      powerMap, warnings
    }}>
      {children}
    </PlcContext.Provider>
  );
};