import React, { createContext, useState, useEffect } from 'react';

export const PlcContext = createContext();

export const PlcProvider = ({ children }) => {
  const [tags, setTags] = useState({
    TOMBOL_1: { type: 'BOOL', value: false },
    MOTOR_UTAMA: { type: 'BOOL', value: false },
    TIMER_1: { type: 'TIMER', value: 0 }
  });

  const [rungs, setRungs] = useState([
    { id: 1, elements: [], output: null } 
  ]);

  const [warnings, setWarnings] = useState({ missingTags: [], doubleCoils: [] });



  const addTag = (name, type = 'BOOL') => {
    if (!tags[name]) setTags(prev => ({ ...prev, [name]: { type, value: false } }));
  };

  const deleteTag = (name) => {
    const newTags = { ...tags };
    delete newTags[name];
    setTags(newTags);
  };

  const updateTag = (name, value) => {
    setTags(prev => {
      if (!prev[name] || prev[name].value === value) return prev; 
      return { ...prev, [name]: { ...prev[name], value } };
    });
  };

  return (
    <PlcContext.Provider value={{ tags, addTag, deleteTag, updateTag, rungs, setRungs, warnings }}>
      {children}
    </PlcContext.Provider>
  );
};