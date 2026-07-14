import React, { useContext, useState, useMemo, useEffect, useRef } from 'react';
import { PlcContext } from '../store/PlcContext';

// Helper Generator ID unik
const generateUniqueId = (prefix = 'el') => {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1000000)}`;
};

// Helper Deep Clone untuk mencegah React Crash (White Screen)
const deepClone = (obj) => JSON.parse(JSON.stringify(obj));

const LadderWorkspace = () => {
  const { rungs, setRungs, tags, setTags, warnings } = useContext(PlcContext);
  const [clipboardRung, setClipboardRung] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);

  // --- MENGHITUNG COIL GANDA UNTUK REL MERAH (HANYA COIL NORMAL) ---
  const doubleCoilTags = useMemo(() => {
    const counts = {};
    (rungs || []).forEach(r => {
      if (r.output && r.output.type === 'COIL' && r.output.tag) {
        counts[r.output.tag] = (counts[r.output.tag] || 0) + 1;
      }
    });
    return Object.keys(counts).filter(tag => counts[tag] > 1);
  }, [rungs]);

  // --- ENGINE REKURSIF AMAN ---
  const removeElementRecursive = (elements, targetId) => {
    return (elements || [])
      .filter(el => String(el.id) !== String(targetId))
      .map(el => {
        if (el.type === 'BRANCH') {
          return {
            ...el,
            branches: (el.branches || []).map(b => removeElementRecursive(b, targetId))
          };
        }
        return el;
      });
  };

  const insertElementRecursive = (elements, targetBranchId, targetPathIndex, insertIndex, newElement) => {
    if (!targetBranchId) {
      const updated = [...(elements || [])];
      updated.splice(insertIndex, 0, newElement);
      return updated;
    }
    return (elements || []).map(el => {
      if (String(el.id) === String(targetBranchId)) {
        const updatedBranches = (el.branches || []).map((branch, idx) => {
          if (String(idx) === String(targetPathIndex)) {
            const updatedBranch = [...(branch || [])];
            updatedBranch.splice(insertIndex, 0, newElement);
            return updatedBranch;
          }
          return branch;
        });
        return { ...el, branches: updatedBranches };
      }
      if (el.type === 'BRANCH') {
        return {
          ...el,
          branches: (el.branches || []).map(b => insertElementRecursive(b, targetBranchId, targetPathIndex, insertIndex, newElement))
        };
      }
      return el;
    });
  };

  // --- TRANSAKSI DATA MATRIKS ---
  const executeMatrixTransaction = ({ sourceRungId, sourceId, sourceBranchId, sourcePath, targetRungId, insertIndex, targetPath, targetBranchId, newType, newGroup, existingTag, newElementId }) => {
    setRungs(prevRungs => {
      const clonedRungs = deepClone(prevRungs);
      let elementToInsert = null;

      if (sourceId && sourceRungId) {
        clonedRungs.forEach(rung => {
          if (String(rung.id) === String(sourceRungId)) {
            if (rung.output && String(rung.output.id) === String(sourceId)) {
              elementToInsert = { ...rung.output };
            } else {
              const findInTree = (els) => {
                for (let el of els) {
                  if (String(el.id) === String(sourceId)) { elementToInsert = { ...el }; break; }
                  if (el.type === 'BRANCH') (el.branches || []).forEach(b => findInTree(b));
                }
              };
              findInTree(rung.elements || []);
            }
          }
        });
      }

      if (!elementToInsert && newType) {
        elementToInsert = { id: newElementId || generateUniqueId(newType.toLowerCase()), type: newType, group: newGroup || 'input', tag: existingTag || null };
        if (newType === 'BRANCH') elementToInsert.branches = [[], []];
      }

      if (!elementToInsert) return clonedRungs;

      let cleanedRungs = clonedRungs.map(rung => {
        if (sourceId && sourceRungId && String(rung.id) === String(sourceRungId)) {
          if (rung.output && String(rung.output.id) === String(sourceId)) return { ...rung, output: null };
          return { ...rung, elements: removeElementRecursive(rung.elements || [], sourceId) };
        }
        return rung;
      });

      let adjustedInsertIndex = insertIndex;
      if (sourceId && String(sourceRungId) === String(targetRungId) && String(sourceBranchId || '') === String(targetBranchId || '') && String(sourcePath || '') === String(targetPath || '')) {
        let currentList = [];
        if (!targetBranchId) {
          currentList = clonedRungs.find(r => String(r.id) === String(targetRungId))?.elements || [];
        } else {
          const findBranch = (els) => {
            for (let e of els) {
              if (String(e.id) === String(targetBranchId)) return e;
              if (e.type === 'BRANCH') {
                const found = findBranch(e.branches.flat());
                if (found) return found;
              }
            }
            return null;
          };
          const branch = findBranch(clonedRungs.find(r => String(r.id) === String(targetRungId))?.elements || []);
          if (branch) currentList = branch.branches[targetPath] || [];
        }
        
        const currentIndex = currentList.findIndex(e => String(e.id) === String(sourceId));
        if (currentIndex !== -1 && currentIndex < insertIndex) {
          adjustedInsertIndex -= 1;
        }
      }

      return cleanedRungs.map(rung => {
        if (String(rung.id) === String(targetRungId)) {
          if (elementToInsert.group === 'output' || newGroup === 'output') {
            return { ...rung, output: elementToInsert };
          }
          return { ...rung, elements: insertElementRecursive(rung.elements || [], targetBranchId, targetPath, adjustedInsertIndex, elementToInsert) };
        }
        return rung;
      });
    });
  };

  // --- PEMBUNGKUS BRANCH AMAN (Memperbaiki Blank Screen) ---
  const wrapWithBranch = (rungId, elementId) => {
    setRungs(prev => {
      const cloned = deepClone(prev);
      return cloned.map(rung => {
        if (String(rung.id) !== String(rungId)) return rung;
        const wrapTree = (els) => {
          if (!els || !Array.isArray(els)) return [];
          let newEls = [];
          for (let el of els) {
            if (String(el.id) === String(elementId)) {
              newEls.push({
                id: generateUniqueId('branch'),
                type: 'BRANCH',
                group: 'input',
                branches: [[{ ...el }], []] // Membungkus lurus dengan aman
              });
            } else if (el.type === 'BRANCH') {
              // Rekursi aman ke dalam sub-branch tanpa melipat gandakan struktur array
              const updatedBranches = (el.branches || []).map(b => wrapTree(b));
              newEls.push({ ...el, branches: updatedBranches });
            } else {
              newEls.push(el);
            }
          }
          return newEls;
        };
        return { ...rung, elements: wrapTree(rung.elements) };
      });
    });
    setSelectedItem(null);
  };

  // --- ENGINE LOGIKA ALIRAN KELISTRIKAN ---
  const powerMap = useMemo(() => {
    const pMap = { elements: {}, wires: {}, outputs: {}, branchIn: {} };
    (rungs || []).forEach(rung => {
      const evaluate = (elements, startPower, pathPrefix) => {
        if (!elements || !Array.isArray(elements)) return startPower;
        let currentPower = startPower;
        elements.forEach((el, index) => {
          pMap.wires[`${pathPrefix}_${index}`] = currentPower;
          let elPower = false;
          if (el.type === 'BRANCH') {
            pMap.branchIn[el.id] = currentPower;
            let branchAnyPowered = false;
            (el.branches || []).forEach((branch, bIdx) => {
              const bPower = evaluate(branch || [], currentPower, `${el.id}_b${bIdx}`);
              if (bPower) branchAnyPowered = true;
            });
            elPower = branchAnyPowered;
          } else if (el.type === 'NO') {
            elPower = currentPower && (tags?.[el.tag]?.value === true);
          } else if (el.type === 'NC') {
            elPower = currentPower && (tags?.[el.tag]?.value === false);
          } else {
            elPower = currentPower;
          }
          pMap.elements[el.id] = elPower;
          currentPower = elPower;
        });
        pMap.wires[`${pathPrefix}_${elements.length}`] = currentPower;
        return currentPower;
      };
      const finalPower = evaluate(rung.elements || [], true, `rung_${rung.id}`);
      pMap.outputs[rung.id] = finalPower;
      if (rung.output) pMap.elements[rung.output.id] = finalPower;
    });
    return pMap;
  }, [rungs, tags]);

  // --- REAL-TIME LATCHING SIMULATION (SET / RESET LOGIK) ---
  useEffect(() => {
    if (!setTags || !tags) return;
    let changed = false;
    const updatedTags = { ...tags };

    rungs.forEach(rung => {
      if (rung.output && rung.output.tag && Object.keys(tags).includes(rung.output.tag)) {
        const isPowered = powerMap.outputs[rung.id];
        const currentVal = tags[rung.output.tag]?.value;

        if (rung.output.type === 'SET') {
          if (isPowered && currentVal !== true) {
            updatedTags[rung.output.tag] = { ...updatedTags[rung.output.tag], value: true };
            changed = true;
          }
        } else if (rung.output.type === 'RESET') {
          if (isPowered && currentVal !== false) {
            updatedTags[rung.output.tag] = { ...updatedTags[rung.output.tag], value: false };
            changed = true;
          }
        } else if (rung.output.type === 'COIL') {
          if (currentVal !== isPowered) {
            updatedTags[rung.output.tag] = { ...updatedTags[rung.output.tag], value: isPowered };
            changed = true;
          }
        }
      }
    });

    if (changed) {
      setTags(updatedTags);
    }
  }, [powerMap, rungs, tags, setTags]);

  // --- FITUR RUNG UMUM ---
  const addRung = () => setRungs([...rungs, { id: generateUniqueId('rung'), elements: [], output: null }]);
  const removeRung = (rungId) => setRungs(rungs.filter(r => String(r.id) !== String(rungId)));
  const copyRung = (rung) => setClipboardRung(rung);
  const pasteRung = () => {
    if (!clipboardRung) return;
    const generateNewIds = (elements) => (elements || []).map(el => {
      if (el.type === 'BRANCH') return { ...el, id: generateUniqueId('branch'), branches: (el.branches || []).map(b => generateNewIds(b || [])) };
      return { ...el, id: generateUniqueId('el') };
    });
    setRungs([...rungs, {
      id: generateUniqueId('rung'),
      elements: generateNewIds(clipboardRung.elements || []),
      output: clipboardRung.output ? { ...clipboardRung.output, id: generateUniqueId('out') } : null
    }]);
  };

  const isSameSelection = (a, b) => {
    if (!a || !b) return false;
    if (a.type !== b.type) return false;
    if (String(a.rungId) !== String(b.rungId)) return false;
    if (a.type === 'element') return String(a.elementId) === String(b.elementId);
    if (a.type === 'zone') return a.index === b.index && String(a.branchId || '') === String(b.branchId || '') && String(a.targetPath || '') === String(b.targetPath || '');
    if (a.type === 'append_or_output') return true;
    return false;
  };

  // --- KONTROL KEYBOARD & NAVIGASI ARROW LINEAR MAJU/MUNDUR ---
  useEffect(() => {
    const getNavOrder = () => {
      const order = [];
      rungs.forEach(rung => {
        const traverse = (elements, branchId = null, targetPath = null) => {
          order.push({ type: 'zone', rungId: rung.id, index: 0, branchId, targetPath });
          elements.forEach((el, i) => {
            order.push({ type: 'element', rungId: rung.id, elementId: el.id, isOutput: false });
            if (el.type === 'BRANCH') {
              (el.branches || []).forEach((path, pathIdx) => {
                traverse(path, el.id, pathIdx);
              });
            }
            order.push({ type: 'zone', rungId: rung.id, index: i + 1, branchId, targetPath });
          });
        };
        traverse(rung.elements || []);
        order.push({ type: 'append_or_output', rungId: rung.id });
        if (rung.output) {
          order.push({ type: 'element', rungId: rung.id, elementId: rung.output.id, isOutput: true });
        }
      });
      return order;
    };

    const moveSelection = (offset) => {
      const navOrder = getNavOrder();
      const currentIndex = navOrder.findIndex(item => isSameSelection(item, selectedItem));
      if (currentIndex !== -1) {
        const nextIndex = Math.max(0, Math.min(navOrder.length - 1, currentIndex + offset));
        setSelectedItem(navOrder[nextIndex]);
      } else if (navOrder.length > 0) {
        setSelectedItem(navOrder[0]);
      }
    };

    const handleCustomMove = () => moveSelection(1);
    window.addEventListener('plc-move-right', handleCustomMove);

    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT') return;

      if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        addRung();
        return;
      }

      if (!selectedItem) return;

      const { type, rungId, elementId, index, targetPath, branchId, isOutput } = selectedItem;

      if ((e.key === 'Delete' || e.key === 'Backspace') && type === 'element') {
        e.preventDefault();
        setRungs(prev => {
          const cloned = deepClone(prev);
          return cloned.map(r => {
            if (String(r.id) === String(rungId)) {
              if (isOutput || String(elementId) === 'output') return { ...r, output: null };
              return { ...r, elements: removeElementRecursive(r.elements || [], elementId) };
            }
            return r;
          });
        });
        setSelectedItem(null);
        return;
      }

      if (e.key === 'ArrowRight') { e.preventDefault(); moveSelection(1); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(-1); return; }

      if (type === 'element') {
        if (e.key === 'Enter') {
          e.preventDefault();
          setSelectedItem(prev => ({ ...prev, isEditing: true }));
          return;
        }
        
        if (/^[a-zA-Z0-9_]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          setSelectedItem(prev => ({ ...prev, isEditing: true, initialChar: e.key }));
          return;
        }
      }

      if (type === 'zone' || type === 'append_or_output') {
        const key = e.key.toLowerCase();
        let typeToInsert = null;
        let groupToInsert = 'input';

        if (key === 'c') typeToInsert = 'NO';
        else if (key === 'v' || key === '/') typeToInsert = 'NC';
        else if (key === 'b') typeToInsert = 'BRANCH';
        else if (key === 'o' || (isOutput && key === 'c')) { 
          typeToInsert = 'COIL'; 
          groupToInsert = 'output'; 
        } else if (key === 's') {
          typeToInsert = 'SET';
          groupToInsert = 'output';
        } else if (key === 'r') {
          typeToInsert = 'RESET';
          groupToInsert = 'output';
        }

        if (typeToInsert) {
          e.preventDefault();
          const targetRung = rungs.find(r => String(r.id) === String(rungId));
          const finalInsertIndex = type === 'append_or_output' ? (targetRung.elements || []).length : index;
          const newElementId = generateUniqueId(typeToInsert.toLowerCase());

          executeMatrixTransaction({
            sourceRungId: null, sourceId: null, sourceBranchId: null, sourcePath: null,
            targetRungId: rungId, insertIndex: finalInsertIndex,
            targetPath, targetBranchId: branchId,
            newType: typeToInsert, newGroup: groupToInsert, newElementId
          });

          if (typeToInsert === 'BRANCH') {
            setSelectedItem({ type: 'zone', rungId, index: 0, branchId: newElementId, targetPath: 0 });
          } else {
            setSelectedItem({
              type: 'element',
              rungId,
              elementId: newElementId,
              isOutput: groupToInsert === 'output',
              isEditing: true 
            });
          }
        }
      }

      if (type === 'element' && !isOutput && String(elementId) !== 'output' && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        wrapWithBranch(rungId, elementId);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('plc-move-right', handleCustomMove);
    };
  }, [selectedItem, rungs, tags]);


  const addBranchPath = (rungId, branchId) => {
    setRungs(prev => {
      const cloned = deepClone(prev);
      return cloned.map(r => {
        if (String(r.id) === String(rungId)) {
          const inject = (els) => (els || []).map(el => {
            if (String(el.id) === String(branchId)) return { ...el, branches: [...(el.branches || []), []] };
            if (el.type === 'BRANCH') return { ...el, branches: (el.branches || []).map(b => inject(b)) };
            return el;
          });
          return { ...r, elements: inject(r.elements || []) };
        }
        return r;
      });
    });
  };

  const removeBranchPath = (rungId, branchId, pathIndex) => {
    setRungs(prev => {
      const cloned = deepClone(prev);
      return cloned.map(r => {
        if (String(r.id) === String(rungId)) {
          const cut = (els) => (els || []).map(el => {
            if (String(el.id) === String(branchId)) {
              const b = [...(el.branches || [])]; b.splice(pathIndex, 1);
              return { ...el, branches: b };
            }
            if (el.type === 'BRANCH') return { ...el, branches: (el.branches || []).map(b => cut(b)) };
            return el;
          });
          return { ...r, elements: cut(r.elements || []) };
        }
        return r;
      });
    });
  };

  const handleDragStartExisting = (e, sourceRungId, id, type, group, tag, branchId = null, pathIdx = null) => {
    e.dataTransfer.setData('type', type); e.dataTransfer.setData('group', group);
    e.dataTransfer.setData('sourceRungId', sourceRungId); e.dataTransfer.setData('sourceId', id);
    e.dataTransfer.setData('tag', tag || '');
    e.dataTransfer.setData('sourceBranchId', branchId || '');
    e.dataTransfer.setData('sourcePath', pathIdx === null ? '' : pathIdx);
  };

  const handleDropInsert = (e, targetRungId, insertIndex, targetPath = null, branchId = null) => {
    e.preventDefault(); e.stopPropagation();
    const type = e.dataTransfer.getData('type'); const group = e.dataTransfer.getData('group');
    const sourceRungId = e.dataTransfer.getData('sourceRungId'); const sourceId = e.dataTransfer.getData('sourceId');
    const tag = e.dataTransfer.getData('tag');
    const sourceBranchId = e.dataTransfer.getData('sourceBranchId');
    const sourcePath = e.dataTransfer.getData('sourcePath');

    if (!type) return;
    executeMatrixTransaction({
      sourceRungId, sourceId, sourceBranchId, sourcePath,
      targetRungId, insertIndex, targetPath, targetBranchId: branchId,
      newType: type, newGroup: group, existingTag: tag
    });
  };

  // --- SUB-KOMPONEN UI ---

  const InsertZone = ({ rungId, index, targetPath = null, branchId = null }) => {
    const [isOver, setIsOver] = useState(false);
    const prefix = branchId ? `${branchId}_b${targetPath}` : `rung_${rungId}`;
    const isPowered = powerMap.wires[`${prefix}_${index}`];

    const isSelected = selectedItem?.type === 'zone' && 
                       String(selectedItem?.rungId) === String(rungId) && 
                       selectedItem?.index === index && 
                       String(selectedItem?.branchId || '') === String(branchId || '') && 
                       String(selectedItem?.targetPath || '') === String(targetPath || '');

    return (
      <div
        onClick={(e) => { e.stopPropagation(); setSelectedItem({ type: 'zone', rungId, index, branchId, targetPath }); }}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsOver(true); }}
        onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsOver(false); }}
        onDrop={(e) => { setIsOver(false); handleDropInsert(e, rungId, index, targetPath, branchId); }}
        className={`relative z-10 flex items-center justify-center h-16 shrink-0 cursor-pointer transition-all duration-150
          ${(isOver || isSelected) ? 'w-12 mx-1' : 'w-4 mx-0 hover:w-8'}`}
      >
        <div className={`absolute left-0 right-0 h-[2.5px] top-[31px] z-10 transition-colors duration-200 
          ${isPowered ? 'bg-green-500 shadow-[0_0_5px_#22c55e]' : 'bg-blue-600'}`}></div>
        
        {(isOver || isSelected) && (
          <div className={`absolute inset-y-2 inset-x-0.5 border-2 border-dashed rounded z-20 transition-all pointer-events-none
            ${isOver ? 'bg-blue-100/80 border-blue-500 scale-105' : 'bg-transparent border-blue-500 ring-2 ring-blue-400/30'}`}>
          </div>
        )}
      </div>
    );
  };

  const PlcSymbol = ({ type, isPowered }) => {
    const baseClass = `w-14 h-12 stroke-[2.5px] fill-none relative z-10 bg-white transition-colors duration-200 ${isPowered ? 'stroke-green-500 text-green-500' : 'stroke-blue-600 text-blue-600'}`;
    if (type === 'NO') return <svg viewBox="0 0 40 40" className={baseClass}><path d="M 0 20 H 12 M 12 10 V 30 M 28 10 V 30 M 28 20 H 40" /></svg>;
    if (type === 'NC') return <svg viewBox="0 0 40 40" className={baseClass}><path d="M 0 20 H 12 M 12 10 V 30 M 28 10 V 30 M 28 20 H 40 M 32 8 L 8 32" /></svg>;
    
    // Normal Output Coil
    if (type === 'COIL') return <svg viewBox="0 0 40 40" className={baseClass}><path d="M 0 20 H 12 M 16 10 C 10 15 10 25 16 30 M 24 10 C 30 15 30 25 24 30 M 28 20 H 40" /></svg>;
    
    // SET Latching Coil (S)
    if (type === 'SET') return (
      <svg viewBox="0 0 40 40" className={baseClass}>
        <path d="M 0 20 H 12 M 16 10 C 10 15 10 25 16 30 M 24 10 C 30 15 30 25 24 30 M 28 20 H 40" />
        <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="900" fill="currentColor" stroke="none" fontFamily="sans-serif">S</text>
      </svg>
    );

    // RESET Latching Coil (R)
    if (type === 'RESET') return (
      <svg viewBox="0 0 40 40" className={baseClass}>
        <path d="M 0 20 H 12 M 16 10 C 10 15 10 25 16 30 M 24 10 C 30 15 30 25 24 30 M 28 20 H 40" />
        <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="900" fill="currentColor" stroke="none" fontFamily="sans-serif">R</text>
      </svg>
    );

    return <svg viewBox="0 0 40 40" className={baseClass}><path d="M 0 20 H 40" /></svg>;
  };

  const PlcBlock = ({ el, rungId, isOutput = false, path = null, branchId = null }) => {
    const isTagInList = Object.keys(tags || {}).includes(el.tag);
    const isDoubleCoil = isOutput && el.type === 'COIL' && doubleCoilTags.includes(el.tag);
    
    // Tag akan MERAH jika: sudah ada isinya tapi TIDAK ada di list tags, ATAU jika terjadi double coil
    const isError = el.tag && (!isTagInList || isDoubleCoil);
    
    const isPowered = powerMap.elements[el.id];
    const isSelected = selectedItem?.type === 'element' && String(selectedItem?.elementId) === String(el.id);
    const isEditing = isSelected && selectedItem?.isEditing;

    const [localTag, setLocalTag] = useState(el.tag || '');
    const [dropdownActiveIndex, setDropdownActiveIndex] = useState(0);
    const inputRef = useRef(null);

    // Dynamic Filtered Tags untuk Custom Dropdown
    const filteredTags = useMemo(() => {
      const allTags = Object.keys(tags || {});
      if (!localTag) return allTags;
      return allTags.filter(t => t.toLowerCase().includes(localTag.toLowerCase()));
    }, [localTag, tags]);

    // Reset active index ketika isi ketikan berubah
    useEffect(() => {
      setDropdownActiveIndex(0);
    }, [localTag]);

    useEffect(() => { setLocalTag(el.tag || ''); }, [el.tag]);

    useEffect(() => {
      if (isEditing && inputRef.current) {
        inputRef.current.focus();
        if (selectedItem.initialChar) {
          setLocalTag(selectedItem.initialChar);
          setSelectedItem(prev => ({ ...prev, initialChar: null }));
        }
      }
    }, [isEditing, selectedItem?.initialChar]);

    const commitTag = (newTag) => {
      setRungs(prev => {
        const cloned = deepClone(prev);
        return cloned.map(r => {
          if (String(r.id) === String(rungId)) {
            if (isOutput && r.output && String(r.output.id) === String(el.id)) {
              return { ...r, output: { ...r.output, tag: newTag } };
            }
            const upd = (els) => (els || []).map(item => {
              if (String(item.id) === String(el.id)) return { ...item, tag: newTag };
              if (item.type === 'BRANCH') return { ...item, branches: (item.branches || []).map(b => upd(b)) };
              return item;
            });
            return { ...r, elements: upd(r.elements || []) };
          }
          return r;
        });
      });
    };

    return (
      <div 
        onClick={(e) => { e.stopPropagation(); setSelectedItem({ type: 'element', rungId, elementId: el.id, isOutput, isEditing: !el.tag }); }}
        draggable 
        onDragStart={(e) => handleDragStartExisting(e, rungId, isOutput ? 'output' : el.id, el.type, el.group || 'output', el.tag, branchId, path)}
        className={`relative group flex flex-col items-center justify-center h-16 cursor-grab transition-all duration-150 shrink-0 z-20 px-1
          ${isSelected ? 'ring-2 ring-blue-500 ring-offset-4 rounded-md bg-blue-50/40 scale-105' : 'hover:scale-102'}`}
      >
        <div className="absolute -top-7 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-[60]">
          {!isOutput && el.type !== 'BRANCH' && (
            <button 
              onClick={(e) => { e.stopPropagation(); wrapWithBranch(rungId, el.id); }}
              className="bg-blue-100 text-blue-700 border border-blue-300 rounded px-1.5 py-0.5 text-[10px] font-bold shadow hover:bg-blue-200 cursor-pointer"
            >Branch</button>
          )}
          <button 
            onClick={(e) => {
              e.stopPropagation();
              setRungs(prev => {
                const cloned = deepClone(prev);
                return cloned.map(r => {
                  if (String(r.id) === String(rungId)) {
                    if (isOutput) return { ...r, output: null };
                    return { ...r, elements: removeElementRecursive(r.elements || [], el.id) };
                  }
                  return r;
                });
              });
              setSelectedItem(null);
            }}
            className="bg-red-100 text-red-700 border border-red-300 rounded px-1.5 py-0.5 text-[10px] font-bold shadow hover:bg-red-200 cursor-pointer"
          >✕</button>
        </div>

        <PlcSymbol type={el.type} isPowered={isPowered} />

        {isEditing ? (
          <div className="absolute top-[44px] z-[100] flex flex-col items-center">
            <input
              ref={inputRef}
              value={localTag}
              onChange={e => setLocalTag(e.target.value)}
              onBlur={() => {
                // Beri waktu sejenak agar klik mouse di dropdown sempat terpicu
                setTimeout(() => {
                  commitTag(localTag);
                  setSelectedItem(prev => (prev ? { ...prev, isEditing: false } : null));
                }, 150);
              }}
              onKeyDown={e => {
                e.stopPropagation();
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setDropdownActiveIndex(prev => (prev + 1) % Math.max(1, filteredTags.length));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setDropdownActiveIndex(prev => (prev - 1 + filteredTags.length) % Math.max(1, filteredTags.length));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  let finalVal = localTag;
                  if (filteredTags.length > 0 && dropdownActiveIndex < filteredTags.length) {
                    finalVal = filteredTags[dropdownActiveIndex];
                  }
                  setLocalTag(finalVal);
                  commitTag(finalVal);
                  setSelectedItem(prev => ({ ...prev, isEditing: false }));
                  setTimeout(() => window.dispatchEvent(new CustomEvent('plc-move-right')), 50);
                } else if (e.key === 'Escape') {
                  setLocalTag(el.tag || '');
                  setSelectedItem(prev => ({ ...prev, isEditing: false }));
                }
              }}
              className={`text-[10px] font-mono font-bold text-center bg-white border outline-none w-24 px-1 py-0.5 shadow-md rounded
                ${isError ? 'text-red-500 border-red-500 ring-1 ring-red-200' : 'text-blue-700 border-blue-500'}`}
            />

            {/* CUSTOM DROPDOWN LIST (BISA KLIK & KEYBOARD) */}
            {filteredTags.length > 0 && (
              <div className="absolute top-[22px] w-28 bg-white border border-slate-200 shadow-xl rounded max-h-36 overflow-y-auto flex flex-col py-1">
                {filteredTags.map((t, idx) => (
                  <div
                    key={t}
                    onMouseDown={(e) => {
                      e.preventDefault(); // Mencegah blur input agar event terpilih
                      e.stopPropagation();
                      setLocalTag(t);
                      commitTag(t);
                      setSelectedItem(null);
                      setTimeout(() => window.dispatchEvent(new CustomEvent('plc-move-right')), 50);
                    }}
                    className={`px-2 py-1 text-[10px] font-mono cursor-pointer transition-colors text-left
                      ${idx === dropdownActiveIndex ? 'bg-blue-600 text-white font-bold' : 'text-slate-700 hover:bg-slate-100'}`}
                  >
                    {t}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            onDoubleClick={(e) => {
              e.stopPropagation();
              setSelectedItem({ type: 'element', rungId, elementId: el.id, isOutput, isEditing: true });
            }}
            className={`absolute top-[44px] text-[10px] font-mono font-bold text-center bg-white border outline-none cursor-text px-1 max-w-[70px] overflow-hidden text-ellipsis whitespace-nowrap z-30 rounded
              ${isError ? 'text-red-600 border-red-300 bg-red-50' : isPowered ? 'text-green-600 border-transparent' : 'text-blue-700 border-transparent hover:border-blue-300'}`}
          >
            {el.tag || '<tag>'}
          </div>
        )}
      </div>
    );
  };

  const BranchBlock = ({ el, rungId }) => {
    const isInputPowered = powerMap.branchIn[el.id];
    const isOutputPowered = powerMap.elements[el.id];
    const branches = el.branches || [[], []];

    return (
      <div 
        onClick={(e) => { e.stopPropagation(); setSelectedItem({ type: 'element', rungId, elementId: el.id, isOutput: false }); }}
        className={`relative flex flex-col items-stretch group/branch min-w-[60px] mr-1 py-0 my-1 cursor-pointer rounded-lg border-2 border-transparent transition-all
          ${selectedItem?.elementId === el.id ? 'border-dashed border-blue-400 bg-blue-50/20' : ''}`}
      >
        <button 
          onClick={(e) => {
            e.stopPropagation();
            setRungs(prev => prev.map(r => (String(r.id) === String(rungId) ? { ...r, elements: removeElementRecursive(r.elements || [], el.id) } : r)));
            setSelectedItem(null);
          }} 
          className="absolute -top-3 -right-2 bg-red-100 text-red-700 border border-red-300 rounded-full w-4 h-4 text-[9px] font-bold opacity-0 group-hover/branch:opacity-100 flex items-center justify-center shadow z-50 cursor-pointer"
        >✕</button>
        
        <div className={`absolute left-[6px] top-[31px] bottom-[31px] w-[2.5px] z-0 transition-colors ${isInputPowered ? 'bg-green-500 shadow-[0_0_5px_#22c55e]' : 'bg-blue-600'}`}></div>
        <div className={`absolute right-[6px] top-[31px] bottom-[31px] w-[2.5px] z-0 transition-colors ${isOutputPowered ? 'bg-green-500 shadow-[0_0_5px_#22c55e]' : 'bg-blue-600'}`}></div>

        {branches.map((branchPath, bIdx) => (
          <div 
            key={bIdx}
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onDrop={(e) => { e.preventDefault(); e.stopPropagation(); handleDropInsert(e, rungId, branchPath?.length || 0, bIdx, el.id); }}
            className="flex items-center relative z-20 h-16 min-w-max px-[6px] mt-2 first:mt-0"
          >
            {branches.length > 2 && (
              <button 
                onClick={(e) => { e.stopPropagation(); removeBranchPath(rungId, el.id, bIdx); }}
                className="absolute left-[-16px] bg-red-100 text-red-700 border border-red-300 rounded-full w-3.5 h-3.5 text-[8px] font-bold opacity-0 group-hover/branch:opacity-100 flex items-center justify-center shadow z-50 cursor-pointer"
              >-</button>
            )}

            <div className={`absolute left-[6px] right-[6px] h-[2.5px] top-[31px] z-0 transition-colors ${isInputPowered ? 'bg-green-500' : 'bg-blue-600'}`}></div>
            
            <InsertZone rungId={rungId} index={0} targetPath={bIdx} branchId={el.id} />
            
            {(branchPath || []).map((child, i) => (
              <React.Fragment key={child.id}>
                {child.type === 'BRANCH' ? <BranchBlock el={child} rungId={rungId} /> : <PlcBlock el={child} rungId={rungId} path={bIdx} branchId={el.id} />}
                <InsertZone rungId={rungId} index={i + 1} targetPath={bIdx} branchId={el.id} />
              </React.Fragment>
            ))}
          </div>
        ))}

        <button 
          onClick={(e) => { e.stopPropagation(); addBranchPath(rungId, el.id); }}
          className="absolute -bottom-3 left-1/2 transform -translate-x-1/2 bg-blue-100 text-blue-700 border border-blue-400 rounded-full w-5 h-5 text-[14px] font-bold flex items-center justify-center shadow z-50 cursor-pointer hover:bg-blue-200 hover:scale-110 transition-transform"
          title="Tambah Jalur Paralel Baru"
        >+</button>
      </div>
    );
  };

  const SmartEndWireZone = ({ rung, isEndPowered }) => {
    const [isOver, setIsOver] = useState(false);
    const isSelected = selectedItem?.type === 'append_or_output' && String(selectedItem?.rungId) === String(rung.id);

    return (
      <div
        onClick={(e) => { e.stopPropagation(); setSelectedItem({ type: 'append_or_output', rungId: rung.id }); }}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsOver(true); }}
        onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsOver(false); }}
        onDrop={(e) => {
          setIsOver(false); e.preventDefault(); e.stopPropagation();
          const group = e.dataTransfer.getData('group');
          const insertIndex = (rung.elements || []).length;
          const targetGroup = group === 'output' ? 'output' : 'input';
          
          executeMatrixTransaction({
            sourceRungId: e.dataTransfer.getData('sourceRungId'),
            sourceId: e.dataTransfer.getData('sourceId'),
            sourceBranchId: e.dataTransfer.getData('sourceBranchId'),
            sourcePath: e.dataTransfer.getData('sourcePath'),
            targetRungId: rung.id,
            insertIndex: targetGroup === 'output' ? 0 : insertIndex,
            targetPath: null, targetBranchId: null,
            newType: e.dataTransfer.getData('type'),
            newGroup: targetGroup,
            existingTag: e.dataTransfer.getData('tag')
          });
        }}
        className={`flex-1 min-w-[150px] z-10 h-16 flex items-center relative cursor-pointer transition-all duration-200
          ${isSelected ? 'bg-blue-50/40' : ''} ${isOver ? 'bg-blue-100/50' : ''}`}
      >
        <div className={`absolute left-0 right-0 h-[2.5px] top-[31px] z-10 transition-colors duration-200 ${isEndPowered ? 'bg-green-500 shadow-[0_0_5px_#22c55e]' : 'bg-blue-600'}`}></div>
        {(isOver || isSelected) && (
          <div className="absolute inset-y-2 inset-x-2 border-2 border-dashed border-blue-500 bg-blue-100/30 rounded z-20 pointer-events-none"></div>
        )}
      </div>
    );
  };

  return (
    <div tabIndex={0} className="flex-1 bg-[#fbfcfd] p-6 overflow-y-auto relative h-full outline-none select-none" onClick={() => setSelectedItem(null)}>
      <div className="flex justify-between items-center mb-8 border-b border-slate-200 pb-4">
        <div className="flex flex-col">
          <h2 className="text-xl font-extrabold text-slate-800 font-serif tracking-wide">WORKSPACE</h2>
          <p className="text-[11px] text-slate-400 font-mono mt-0.5">Hotkeys: Huruf Langsung (Ketik Tag) | [C] NO | [V] NC | [S] SET Coil | [R] RESET Coil | [O] Coil | [B] Branch | [R] New Rung | [Arrow] Navigasi</p>
        </div>
        <div className="flex gap-2">
          {clipboardRung && <button onClick={pasteRung} className="px-4 py-1.5 bg-slate-200 text-slate-700 rounded text-sm font-medium hover:bg-slate-300 transition-colors">Paste Rung</button>}
          <button onClick={addRung} className="px-4 py-1.5 bg-blue-600 text-white rounded text-sm font-medium shadow-sm hover:bg-blue-700 transition-colors">+ Add Rung</button>
        </div>
      </div>

      <div className="flex flex-col gap-8 pb-20">
        {(rungs || []).map((rung, index) => {
          const isEndPowered = powerMap.outputs[rung.id];
          
          // Deteksi Error Coil Duplikat murni untuk COIL normal (SET/RESET diabaikan)
          const hasCoilError = rung.output && rung.output.type === 'COIL' && doubleCoilTags.includes(rung.output.tag);
          const railColorLeft = hasCoilError ? 'bg-red-500 shadow-[2px_0_5px_#ef4444]' : 'bg-green-500 shadow-[2px_0_5px_#22c55e]';
          const railColorRight = hasCoilError ? 'bg-red-500 shadow-[-2px_0_5px_#ef4444]' : 'bg-blue-500 shadow-[-2px_0_5px_#3b82f6]';

          return (
            <div key={rung.id} className="w-full flex flex-col relative min-h-[140px] bg-white border border-slate-200 shadow-sm rounded-lg">
              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex justify-between items-center z-30 rounded-t-lg">
                <span className="text-sm font-black text-slate-700">Rung {String(index).padStart(3, '0')}</span>
                <div className="flex gap-2">
                  <button onClick={() => copyRung(rung)} className="text-[10px] bg-white text-slate-600 px-2 py-1 border border-slate-300 hover:bg-slate-100 rounded transition-colors shadow-sm">Copy</button>
                  <button onClick={() => removeRung(rung.id)} className="text-[10px] bg-white text-slate-600 px-2 py-1 border border-slate-300 hover:bg-red-100 hover:text-red-700 rounded transition-colors shadow-sm">Delete</button>
                </div>
              </div>

              <div className="flex-1 relative flex overflow-x-auto min-h-[120px] py-8">
                {/* Rel Power Kiri */}
                <div className={`w-[3px] sticky left-0 z-20 transition-colors duration-300 ${railColorLeft}`}></div>

                <div className="flex-1 flex items-start pl-4 pr-8 relative min-w-max">
                  {/* Kabel Default Lurus */}
                  <div className="absolute left-0 right-0 h-[2.5px] bg-blue-600 z-0 top-[31px] pointer-events-none"></div>

                  <div className="flex items-start z-10 min-w-max bg-transparent">
                    {(rung.elements || []).map((el, i) => (
                      <React.Fragment key={el.id}>
                        {i === 0 && <InsertZone rungId={rung.id} index={0} />}
                        {el.type === 'BRANCH' ? <BranchBlock el={el} rungId={rung.id} /> : <PlcBlock el={el} rungId={rung.id} path={null} branchId={null} />}
                        <InsertZone rungId={rung.id} index={i + 1} />
                      </React.Fragment>
                    ))}
                  </div>

                  <SmartEndWireZone rung={rung} isEndPowered={isEndPowered} />

                  {rung.output && (
                    <div className="z-20 bg-transparent px-2 sticky right-2 flex items-start">
                      <PlcBlock el={rung.output} rungId={rung.id} isOutput={true} />
                    </div>
                  )}
                </div>

                {/* Rel Power Kanan */}
                <div className={`w-[3px] sticky right-0 z-20 transition-colors duration-300 ${railColorRight}`}></div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default LadderWorkspace;