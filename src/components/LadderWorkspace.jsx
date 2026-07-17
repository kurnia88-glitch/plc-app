import React, { useContext, useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { PlcContext } from '../store/PlcContext';

const generateUniqueId = (prefix = 'el') => {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1000000)}`;
};

const deepClone = (obj) => JSON.parse(JSON.stringify(obj));

const createInstruction = (type, id, group, tag = null) => {
  const base = { id, type, group, tag };
  if (type === 'MOVE') return { ...base, source: '', target: '' };
  if (['ADD', 'SUB', 'MUL', 'DIV'].includes(type)) return { ...base, in1: '', in2: '', out: '' };
  if (type === 'COMPARE') return { ...base, left: '', operator: '==', right: '' };
  if (type === 'CNT') return { ...base, pv: '0', reset: '' }; 
  if (type === 'CNTR') return { ...base, pv: '0', down: '', reset: '' }; 
  if (type === 'BRANCH') return { ...base, branches: [[], []] };
  return base;
};

const INSTRUCTION_TYPES = ['MOVE', 'ADD', 'SUB', 'MUL', 'DIV', 'CNT', 'CNTR', 'COMPARE'];
const INSTRUCTION_LABELS = {
  MOVE: 'MOVE — IN, OUT', ADD: 'ADD — IN1, IN2, OUT', SUB: 'SUB — IN1, IN2, OUT',
  MUL: 'MUL — IN1, IN2, OUT', DIV: 'DIV — IN1, IN2, OUT',
  CNT: 'CNT — Output, Target, Reset', CNTR: 'CNTR — Output, Target, Up, Down, Reset',
  COMPARE: 'COMPARE — >, <, >=, <=, =='
};

const isIncompleteInstruction = (element) => {
  if (['NO', 'NC', 'P', 'N', 'COIL', 'SET', 'RESET'].includes(element.type)) return !element.tag;
  if (element.type === 'MOVE') return !element.source || !element.target;
  if (['ADD', 'SUB', 'MUL', 'DIV'].includes(element.type)) return !element.in1 || !element.in2 || !element.out;
  if (element.type === 'COMPARE') return !element.left || !element.right || !['>', '<', '>=', '<=', '=='].includes(element.operator);
  if (element.type === 'CNT') return !element.Output || !element.pv || !element.reset; 
  if (element.type === 'CNTR') return !element.Output || !element.pv || !element.down || !element.reset; 
  return false;
};

const rungHasIncompleteComponent = (rung) => {
  const hasIncomplete = (elements) => (elements || []).some(element =>
    element.type === 'BRANCH' ? hasIncomplete(element.branches?.flat()) : isIncompleteInstruction(element)
  );
  return hasIncomplete(rung.elements) || (rung.output && isIncompleteInstruction(rung.output));
};

const InstructionMenuPortal = ({ instructionMenu, setInstructionMenu, instructionInputRef, chooseInstruction }) => {
  if (!instructionMenu) return null;
  const choices = INSTRUCTION_TYPES.filter(type => INSTRUCTION_LABELS[type].toLowerCase().includes(instructionMenu.query.toLowerCase()));
  
  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm" onClick={() => setInstructionMenu(null)}>
      <div className="bg-white rounded-lg shadow-2xl border border-slate-200 w-80 p-4 transform transition-all" onClick={e => e.stopPropagation()}>
        <h3 className="text-sm font-bold text-slate-700 mb-3 border-b pb-2">Insert Instruction</h3>
        <input
          ref={instructionInputRef}
          value={instructionMenu.query}
          onChange={e => setInstructionMenu(current => ({ ...current, query: e.target.value, activeIndex: 0 }))}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setInstructionMenu(c => ({ ...c, activeIndex: (c.activeIndex + 1) % Math.max(1, choices.length) })); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setInstructionMenu(c => ({ ...c, activeIndex: (c.activeIndex - 1 + choices.length) % Math.max(1, choices.length) })); }
            else if (e.key === 'Enter' && choices.length) { e.preventDefault(); chooseInstruction(choices[instructionMenu.activeIndex]); }
            else if (e.key === 'Escape') setInstructionMenu(null);
          }}
          placeholder="Ketik instruksi: MOVE, ADD, CMP..."
          className="w-full text-sm p-2 border border-blue-400 rounded outline-none"
        />
        <div className="mt-2 max-h-60 overflow-y-auto">
          {choices.map((instruction, index) => (
            <button key={instruction} onClick={() => chooseInstruction(instruction)} className={`w-full text-left px-2 py-2 text-xs rounded ${index === instructionMenu.activeIndex ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 text-slate-700'}`}>{INSTRUCTION_LABELS[instruction]}</button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
};

const LadderWorkspace = () => {
  const { rungs, setRungs, tags, setHistory, powerMap, counters, undo, redo } = useContext(PlcContext);
  const [clipboard, setClipboard] = useState({ type: null, data: null });
  const [selectedItem, setSelectedItem] = useState(null);
  const [selectedRungs, setSelectedRungs] = useState([]);
  
  const [selectedElements, setSelectedElements] = useState({ rungId: null, ids: [] });
  const [dragBox, setDragBox] = useState(null);
  const [draggedRungId, setDraggedRungId] = useState(null);
  const [rungDropId, setRungDropId] = useState(null);
  const [movedRungId, setMovedRungId] = useState(null);
  const [instructionMenu, setInstructionMenu] = useState(null);
  const instructionInputRef = useRef(null);
  const workspaceContainerRef = useRef(null);

  const [projectName, setProjectName] = useState("Untitled Project");
  const fileInputRef = useRef(null);

  // ================= FITUR SAVE & LOAD =================
  
  const saveToLocalStorage = () => {
    const dataToSave = { projectName, tags, rungs: rungs };
    localStorage.setItem('plc_ladder_diagram', JSON.stringify(dataToSave));
    alert(`Project "${projectName}" berhasil disimpan di browser!`);
  };

  const loadFromLocalStorage = () => {
    const savedData = localStorage.getItem('plc_ladder_diagram');
    if (!savedData) {
      alert("Tidak ada data project yang tersimpan di browser.");
      return;
    }
    try {
      const parsed = JSON.parse(savedData);
      if (parsed.projectName) setProjectName(parsed.projectName);
      if (parsed.tags) setTags(parsed.tags);
      if (parsed.rungs) {
        setHistory({ past: [], present: parsed.rungs, future: [] });
      }
      alert(`Project "${parsed.projectName || 'Untitled'}" berhasil di-load!`);
    } catch (error) {
      alert("Gagal membaca data simpanan: Format tidak valid.");
    }
  };

  const exportToJsonFile = () => {
    const dataToSave = { projectName, tags, rungs: rungs };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(dataToSave, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `${projectName.replace(/\s+/g, '_')}_ladder.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleImportJson = (e) => {
    const fileReader = new FileReader();
    const file = e.target.files[0];
    if (!file) return;

    fileReader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (parsed.projectName) setProjectName(parsed.projectName);
        if (parsed.tags) setTags(parsed.tags);
        if (parsed.rungs) {
          setHistory({ past: [], present: parsed.rungs, future: [] });
        }
        alert(`File "${file.name}" berhasil di-import!`);
      } catch (err) {
        alert("Gagal membaca file JSON. Pastikan format filenya sesuai.");
      }
    };
    fileReader.readAsText(file);
    e.target.value = "";
  };

  const lastTagClickRef = useRef({ id: null, time: 0 });

  const doubleCoilTags = useMemo(() => {
    const counts = {};
    (rungs || []).forEach(r => {
      if (r.output && r.output.type === 'COIL' && r.output.tag) {
        counts[r.output.tag] = (counts[r.output.tag] || 0) + 1;
      }
    });
    return Object.keys(counts).filter(tag => counts[tag] > 1);
  }, [rungs]);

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

  const findElementIndexInScope = (rung, branchId, targetPath, elementId) => {
    if (!branchId) return (rung?.elements || []).findIndex(e => String(e.id) === String(elementId));
    const findBranchEl = (els) => {
      for (const e of (els || [])) {
        if (String(e.id) === String(branchId)) return e;
        if (e.type === 'BRANCH') {
          for (const b of (e.branches || [])) {
            const found = findBranchEl(b);
            if (found) return found;
          }
        }
      }
      return null;
    };
    const branchEl = findBranchEl(rung?.elements || []);
    const arr = (branchEl?.branches || [])[targetPath] || [];
    return arr.findIndex(e => String(e.id) === String(elementId));
  };

  const deleteElementAndSelectLeft = (rungId, elementId, isOutput, branchId = null, targetPath = null) => {
    if (isOutput) {
      setRungs(prev => prev.map(r => String(r.id) === String(rungId) ? { ...r, output: null } : r));
      setSelectedItem({ type: 'append_or_output', rungId });
      return;
    }
    const rung = rungs.find(r => String(r.id) === String(rungId));
    const leftIndex = rung ? findElementIndexInScope(rung, branchId, targetPath, elementId) : -1;
    setRungs(prev => prev.map(r => String(r.id) === String(rungId) ? { ...r, elements: removeElementRecursive(r.elements || [], elementId) } : r));
    setSelectedItem({ type: 'zone', rungId, index: leftIndex >= 0 ? leftIndex : 0, branchId, targetPath });
  };

  const insertElementRecursive = (elements, targetBranchId, targetPathIndex, insertIndex, newElement) => {
    if (!targetBranchId) {
      const updated = [...(elements || [])];
      if (Array.isArray(newElement)) updated.splice(insertIndex, 0, ...newElement);
      else updated.splice(insertIndex, 0, newElement);
      return updated;
    }
    return (elements || []).map(el => {
      if (String(el.id) === String(targetBranchId)) {
        const updatedBranches = (el.branches || []).map((branch, idx) => {
          if (String(idx) === String(targetPathIndex)) {
            const updatedBranch = [...(branch || [])];
            if (Array.isArray(newElement)) updatedBranch.splice(insertIndex, 0, ...newElement);
            else updatedBranch.splice(insertIndex, 0, newElement);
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
        elementToInsert = createInstruction(newType, newElementId || generateUniqueId(newType.toLowerCase()), newGroup || 'input', existingTag || null);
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

  const addBranchPath = (rungId, branchId) => {
    let newPathIndex = 0;
    setRungs(prev => {
      const cloned = deepClone(prev);
      return cloned.map(r => {
        if (String(r.id) === String(rungId)) {
          const inject = (els) => (els || []).map(el => {
            if (String(el.id) === String(branchId)) {
              newPathIndex = (el.branches || []).length;
              return { ...el, branches: [...(el.branches || []), []] };
            }
            if (el.type === 'BRANCH') return { ...el, branches: (el.branches || []).map(b => inject(b)) };
            return el;
          });
          return { ...r, elements: inject(r.elements || []) };
        }
        return r;
      });
    });
    setTimeout(() => setSelectedItem({ type: 'zone', rungId, index: 0, branchId, targetPath: newPathIndex }), 0);
  };

  const wrapWithBranch = (rungId, elementId, containingBranchId = null) => {
    const newBranchId = generateUniqueId('branch');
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
                id: newBranchId,
                type: 'BRANCH',
                group: 'input',
                branches: [[{ ...el }], []]
              });
            } else if (el.type === 'BRANCH') {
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
    setTimeout(() => setSelectedItem({ type: 'zone', rungId, index: 0, branchId: newBranchId, targetPath: 1 }), 0);
  };

  const removeBranchPath = (rungId, branchId, pathIndex) => {
    setRungs(prev => {
      const cloned = deepClone(prev);
      return cloned.map(r => {
        if (String(r.id) === String(rungId)) {
          const cut = (els) => {
            let newEls = [];
            for (let el of (els || [])) {
              if (String(el.id) === String(branchId)) {
                const b = [...(el.branches || [])]; 
                b.splice(pathIndex, 1);
                if (b.length <= 1) newEls.push(...(b[0] || []));
                else newEls.push({ ...el, branches: b });
              } else if (el.type === 'BRANCH') {
                newEls.push({ ...el, branches: (el.branches || []).map(branch => cut(branch)) });
              } else {
                newEls.push(el);
              }
            }
            return newEls;
          };
          return { ...r, elements: cut(r.elements || []) };
        }
        return r;
      });
    });
  };

  const addRung = () => {
    const rungId = generateUniqueId('rung');
    const newRung = { id: rungId, elements: [], output: null };
    setRungs(previous => {
      if (selectedItem && selectedItem.rungId) {
        const index = previous.findIndex(r => String(r.id) === String(selectedItem.rungId));
        if (index !== -1) {
          const next = [...previous];
          next.splice(index + 1, 0, newRung);
          return next;
        }
      }
      return [...previous, newRung];
    });
    setTimeout(() => {
      setSelectedItem({ type: 'append_or_output', rungId, isEditing: false });
      setSelectedElements({ rungId: null, ids: [] });
      setSelectedRungs([]);
      if (workspaceContainerRef.current) workspaceContainerRef.current.focus();
    }, 50);
  };

  const removeRung = (rungId) => setRungs(rungs.filter(r => String(r.id) !== String(rungId)));
  
  const generateNewIds = (elements) => (elements || []).map(el => {
    if (el.type === 'BRANCH') return { ...el, id: generateUniqueId('branch'), branches: (el.branches || []).map(b => generateNewIds(b || [])) };
    return { ...el, id: generateUniqueId('el') };
  });

  const pasteClipboard = () => {
    if (!clipboard || !clipboard.data) return;

    if (clipboard.type === 'rungs') {
      const newRungs = clipboard.data.map(rung => ({
        id: generateUniqueId('rung'),
        elements: generateNewIds(rung.elements || []),
        output: rung.output ? { ...rung.output, id: generateUniqueId('out') } : null
      }));
      
      setRungs(prev => {
        const next = [...prev];
        let insertIndex = next.length;
        if (selectedItem && selectedItem.rungId) {
          const idx = next.findIndex(r => String(r.id) === String(selectedItem.rungId));
          if (idx !== -1) insertIndex = idx + 1;
        } else if (selectedRungs.length > 0) {
          const lastRungId = selectedRungs[selectedRungs.length - 1];
          const idx = next.findIndex(r => String(r.id) === String(lastRungId));
          if (idx !== -1) insertIndex = idx + 1;
        }
        next.splice(insertIndex, 0, ...newRungs);
        return next;
      });
    } else if (clipboard.type === 'elements') {
      if (!selectedItem || !selectedItem.rungId) return;
      const newElements = generateNewIds(clipboard.data);
      
      setRungs(prev => {
        const cloned = deepClone(prev);
        return cloned.map(r => {
          if (String(r.id) === String(selectedItem.rungId)) {
            let insertIdx = 0;
            if (selectedItem.type === 'zone') insertIdx = selectedItem.index;
            else if (selectedItem.type === 'append_or_output') insertIdx = (r.elements || []).length;
            
            const inputs = [];
            let pastedOutput = null;
            
            newElements.forEach(el => {
               if (el.group === 'output' || ['COIL', 'SET', 'RESET'].includes(el.type)) {
                  pastedOutput = el; 
               } else {
                  inputs.push(el);
               }
            });
            
            return {
              ...r,
              elements: insertElementRecursive(r.elements || [], selectedItem.branchId, selectedItem.targetPath, insertIdx, inputs),
              output: pastedOutput || r.output 
            };
          }
          return r;
        });
      });
    }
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

  const openInstructionMenu = (selection) => {
    if (!selection) return;
    setInstructionMenu({ query: '', activeIndex: 0, selection });
    setTimeout(() => { if (instructionInputRef.current) instructionInputRef.current.focus(); }, 10);
  };

  useEffect(() => {
    const getNavOrder = () => {
      const order = [];
      rungs.forEach(rung => {
        const traverse = (elements, branchId = null, targetPath = null) => {
          order.push({ type: 'zone', rungId: rung.id, index: 0, branchId, targetPath });
          elements.forEach((el, i) => {
            order.push({ type: 'element', rungId: rung.id, elementId: el.id, isOutput: false, branchId, targetPath, elementType: el.type });
            if (el.type === 'BRANCH') {
              (el.branches || []).forEach((path, pathIdx) => traverse(path, el.id, pathIdx));
            }
            order.push({ type: 'zone', rungId: rung.id, index: i + 1, branchId, targetPath });
          });
        };
        traverse(rung.elements || []);
        order.push({ type: 'append_or_output', rungId: rung.id });
        if (rung.output) {
          order.push({ type: 'element', rungId: rung.id, elementId: rung.output.id, isOutput: true, elementType: rung.output.type });
        }
      });
      return order;
    };

    const getDomId = (item) => {
      if (!item) return null;
      if (item.type === 'zone') return `zone_${item.rungId}_${item.index}_${item.branchId || 'main'}_${item.targetPath || '0'}`;
      if (item.type === 'element') return `block-${item.elementId}`;
      if (item.type === 'append_or_output') return `zone_append_${item.rungId}`;
      return null;
    };

    const moveSpatial = (dx, dy) => {
      if (!selectedItem) return;
      setSelectedElements({ rungId: null, ids: [] });
      setSelectedRungs([]);

      const navOrder = getNavOrder();
      const currentId = getDomId(selectedItem);
      const currentEl = document.getElementById(currentId);
      if (!currentEl) return;

      const currentRect = currentEl.getBoundingClientRect();
      const currentCenter = {
          x: currentRect.left + currentRect.width / 2,
          y: currentRect.top + currentRect.height / 2
      };

      let bestLeftRight = null;
      let minLeftRightDist = Infinity;
      const rowThreshold = 25; 

      let verticalCandidates = [];

      navOrder.forEach(item => {
          if (isSameSelection(item, selectedItem)) return;
          if (item.type === 'element' && item.elementType === 'BRANCH') return; 

          const id = getDomId(item);
          const el = document.getElementById(id);
          if (!el) return;

          const rect = el.getBoundingClientRect();
          const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };

          if (dx !== 0) { 
              if (Math.abs(center.y - currentCenter.y) <= rowThreshold) {
                  const diffX = center.x - currentCenter.x;
                  if ((dx > 0 && diffX > 0) || (dx < 0 && diffX < 0)) {
                      if (item.rungId === selectedItem.rungId) {
                          const dist = Math.abs(diffX);
                          if (dist < minLeftRightDist) {
                              minLeftRightDist = dist;
                              bestLeftRight = item;
                          }
                      }
                  }
              }
          } else if (dy !== 0) { 
              const diffY = center.y - currentCenter.y;
              if ((dy > 0 && diffY > 0) || (dy < 0 && diffY < 0)) {
                  const distY = Math.abs(diffY);
                  if (distY > rowThreshold) { 
                      verticalCandidates.push({
                          item,
                          rungId: item.rungId,
                          distY: distY,
                          distX: Math.abs(center.x - currentCenter.x)
                      });
                  }
              }
          }
      });

      let finalSelection = null;

      if (dx !== 0 && bestLeftRight) {
          finalSelection = bestLeftRight;
      } else if (dy !== 0 && verticalCandidates.length > 0) {
          let targetCands = verticalCandidates.filter(c => c.rungId === selectedItem.rungId);
          let isSameRung = true;

          if (targetCands.length === 0) {
              targetCands = verticalCandidates;
              isSameRung = false;
          }

          const minDistY = Math.min(...targetCands.map(c => c.distY));
          let rowCands = targetCands.filter(c => Math.abs(c.distY - minDistY) <= rowThreshold);
          rowCands.sort((a, b) => a.distX - b.distX);

          if (isSameRung) {
              finalSelection = rowCands[0].item;
          } else {
              finalSelection = { type: 'zone', rungId: rowCands[0].rungId, index: 0, branchId: null, targetPath: null };
          }
      }

      if (finalSelection) {
          setSelectedItem(finalSelection);
          setTimeout(() => {
              const el = document.getElementById(getDomId(finalSelection));
              if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
          }, 10);
      }
    };

    const handleCustomMove = () => moveSpatial(1, 0);
    window.addEventListener('plc-move-right', handleCustomMove);

    const handleKeyDown = (e) => {
      if (e.target.matches('input, select, textarea, [contenteditable="true"]')) return;
      if (instructionMenu) return;

      if (e.ctrlKey) {
        if (e.key.toLowerCase() === 'a') {
          e.preventDefault();
          
          if (selectedItem && (selectedItem.type === 'element' || selectedItem.type === 'zone' || selectedItem.type === 'append_or_output')) {
             const targetRung = rungs.find(r => r.id === selectedItem.rungId);
             if (targetRung) {
                const allElementIds = [];
                const extractIds = (els) => els.forEach(el => {
                   allElementIds.push(el.id);
                   if (el.type === 'BRANCH') extractIds(el.branches.flat());
                });
                extractIds(targetRung.elements || []);
                if (targetRung.output) allElementIds.push(targetRung.output.id);
                setSelectedElements({ rungId: targetRung.id, ids: allElementIds });
             }
          } else {
             setSelectedRungs(rungs.map(r => r.id));
             setSelectedElements({ rungId: null, ids: [] });
          }
          return;
        }

        if (e.key.toLowerCase() === 'z') { 
          e.preventDefault(); 
          if (e.shiftKey) redo(); else undo(); 
          return; 
        }
        if (e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }

        if (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'x') {
           let idsToCopy = [...selectedElements.ids];
           let targetRungId = selectedElements.rungId;

           if (idsToCopy.length === 0 && selectedItem && selectedItem.type === 'element') {
             idsToCopy = [selectedItem.elementId];
             targetRungId = selectedItem.rungId;
           }

           if (idsToCopy.length > 0) {
             e.preventDefault();
             const rungObj = rungs.find(r => String(r.id) === String(targetRungId));
             if (rungObj) {
               const filterExtracted = (els) => els.filter(el => idsToCopy.includes(el.id)).map(el => {
                 if (el.type === 'BRANCH') return { ...el, branches: el.branches.map(b => filterExtracted(b)) };
                 return el;
               });
               
               let copiedElements = filterExtracted(rungObj.elements || []);
               if (rungObj.output && idsToCopy.includes(rungObj.output.id)) {
                 copiedElements.push(rungObj.output);
               }
               
               setClipboard({ type: 'elements', data: deepClone(copiedElements) });

               if (e.key.toLowerCase() === 'x') {
                 setRungs(prev => prev.map(r => {
                   if (String(r.id) === String(targetRungId)) {
                     let newRung = { ...r };
                     idsToCopy.forEach(id => {
                       if (newRung.output && newRung.output.id === id) newRung.output = null;
                       newRung.elements = removeElementRecursive(newRung.elements || [], id);
                     });
                     return newRung;
                   }
                   return r;
                 }));
                 setSelectedElements({ rungId: null, ids: [] });
                 setSelectedItem(null);
               }
             }
           } else if (selectedRungs.length > 0) {
             e.preventDefault();
             const copiedRungs = rungs.filter(r => selectedRungs.includes(r.id));
             setClipboard({ type: 'rungs', data: deepClone(copiedRungs) });
             if (e.key.toLowerCase() === 'x') {
               setRungs(prev => prev.filter(r => !selectedRungs.includes(r.id)));
               setSelectedRungs([]);
               setSelectedItem(null);
             }
           }
           return;
        }

        if (e.key.toLowerCase() === 'v') {
           e.preventDefault();
           pasteClipboard();
           return;
        }
      }

      if (e.key.toLowerCase() === 'r') { e.preventDefault(); addRung(); return; }

      if ((e.key === 'Delete' || e.key === 'Backspace')) {
        if (selectedElements.ids.length > 0) {
          e.preventDefault();
          setRungs(prev => prev.map(r => {
            if (r.id === selectedElements.rungId) {
              let newRung = { ...r };
              selectedElements.ids.forEach(id => {
                if (newRung.output && newRung.output.id === id) newRung.output = null;
                newRung.elements = removeElementRecursive(newRung.elements || [], id);
              });
              return newRung;
            }
            return r;
          }));
          setSelectedElements({ rungId: null, ids: [] });
          setSelectedItem(null);
          return;
        } else if (selectedRungs.length > 0) {
          e.preventDefault();
          setRungs(prev => prev.filter(r => !selectedRungs.includes(r.id)));
          setSelectedRungs([]);
          setSelectedItem(null);
          return;
        }
      }

      if (!selectedItem) return;
      const { type, rungId, index, branchId, targetPath, elementId, isOutput } = selectedItem;

      if ((e.key === 'Delete' || e.key === 'Backspace') && type === 'element') {
        e.preventDefault();
        deleteElementAndSelectLeft(rungId, elementId, isOutput, branchId, targetPath);
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && (type === 'append_or_output' || type === 'zone')) {
        e.preventDefault();
        removeRung(rungId);
        setSelectedItem(null);
        return;
      }

      if (e.key === 'ArrowRight') { e.preventDefault(); moveSpatial(1, 0); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); moveSpatial(-1, 0); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); moveSpatial(0, 1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveSpatial(0, -1); return; }

      if (type === 'element') {
        if (e.key === 'Enter') {
          e.preventDefault();
          setSelectedItem(prev => ({ ...prev, isEditing: true }));
          return;
        }
        if (/^[a-zA-Z0-9_]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !['b','c','v','p','n','o','s','u','i'].includes(e.key.toLowerCase())) {
          e.preventDefault();
          setSelectedItem(prev => ({ ...prev, isEditing: true, initialChar: e.key }));
          return;
        }
        if (e.key.toLowerCase() === 'b' && !isOutput && String(elementId) !== 'output') {
          e.preventDefault(); wrapWithBranch(rungId, elementId, branchId); return;
        }
      }

      if (type === 'zone' || type === 'append_or_output' || type === 'element') {
        const key = e.key.toLowerCase();
        let typeToInsert = null;
        let groupToInsert = 'input';
        
        if (key === 'i') { e.preventDefault(); openInstructionMenu(selectedItem); return; }
        
        if (key === 'c') typeToInsert = 'NO';
        else if (key === 'v' || key === '/') typeToInsert = 'NC';
        else if (key === 'p') typeToInsert = 'P';
        else if (key === 'n') typeToInsert = 'N';
        else if (key === 'o') { typeToInsert = 'COIL'; groupToInsert = 'output'; }
        else if (key === 's') { typeToInsert = 'SET'; groupToInsert = 'output'; }
        else if (key === 'u') { typeToInsert = 'RESET'; groupToInsert = 'output'; }
        else if (key === 'b') typeToInsert = 'BRANCH';

        if (typeToInsert) {
          e.preventDefault();
          const newElementId = generateUniqueId(typeToInsert.toLowerCase());
          let insertIndex = index;
          if (type === 'append_or_output') {
            insertIndex = rungs.find(r => r.id === rungId)?.elements?.length || 0;
          } else if (type === 'element' && !isOutput) {
            const rungElements = rungs.find(r => r.id === rungId)?.elements || [];
            let foundIndex = rungElements.findIndex(el => el.id === elementId);
            insertIndex = foundIndex !== -1 ? foundIndex + 1 : 0;
          }

          executeMatrixTransaction({
            sourceRungId: null, sourceId: null,
            targetRungId: rungId, insertIndex, targetPath, targetBranchId: branchId,
            newType: typeToInsert, newGroup: groupToInsert, newElementId
          });

          if (typeToInsert === 'BRANCH') {
            setSelectedItem({ type: 'zone', rungId, index: 0, branchId: newElementId, targetPath: 0 });
          } else {
            setSelectedItem({ type: 'element', rungId, elementId: newElementId, isOutput: groupToInsert === 'output', isEditing: true });
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('plc-move-right', handleCustomMove);
    };
  }, [selectedItem, selectedRungs, selectedElements, rungs, tags, instructionMenu, clipboard]);

  const moveRung = (offset) => {
    if (!selectedItem) return;
    const currentRungIndex = rungs.findIndex(r => String(r.id) === String(selectedItem.rungId));
    const nextRungIndex = Math.max(0, Math.min(rungs.length - 1, currentRungIndex + offset));
    
    if (currentRungIndex !== nextRungIndex) {
      const targetRung = rungs[nextRungIndex];
      setSelectedItem({ type: 'zone', rungId: targetRung.id, index: 0, branchId: null, targetPath: null });
    }
  };

  const handleDragBoxStart = (e, rungId) => {
    if (e.button !== 0 || e.target.closest('button, input, select, .cursor-pointer, .cursor-grab')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const startX = e.clientX - rect.left;
    const startY = e.clientY - rect.top;
    setDragBox({ startX, startY, currentX: startX, currentY: startY, rungId, rectLeft: rect.left, rectTop: rect.top });
    setSelectedElements({ rungId: null, ids: [] });
    setSelectedRungs([]);
  };

  const handleDragBoxMove = (e, rungId) => {
    if (!dragBox || dragBox.rungId !== rungId) return;
    setDragBox(prev => ({
      ...prev,
      currentX: e.clientX - prev.rectLeft,
      currentY: e.clientY - prev.rectTop
    }));
  };

  const handleDragBoxEnd = (e, rung) => {
    if (!dragBox || dragBox.rungId !== rung.id) return;
    
    const xMin = Math.min(dragBox.startX, dragBox.currentX);
    const xMax = Math.max(dragBox.startX, dragBox.currentX);
    const yMin = Math.min(dragBox.startY, dragBox.currentY);
    const yMax = Math.max(dragBox.startY, dragBox.currentY);
    
    const elementsToSelect = [];
    
    const checkIntersection = (elements) => {
      elements.forEach(el => {
        const domEl = document.getElementById(`block-${el.id}`);
        if (domEl) {
          const elRect = domEl.getBoundingClientRect();
          const relativeLeft = elRect.left - dragBox.rectLeft;
          const relativeTop = elRect.top - dragBox.rectTop;
          const relativeRight = relativeLeft + elRect.width;
          const relativeBottom = relativeTop + elRect.height;
          
          if (xMin < relativeRight && xMax > relativeLeft && yMin < relativeBottom && yMax > relativeTop) {
            elementsToSelect.push(el.id);
          }
        }
        if (el.type === 'BRANCH') checkIntersection(el.branches.flat());
      });
    };
    
    checkIntersection(rung.elements || []);
    if (rung.output) {
       const domEl = document.getElementById(`block-${rung.output.id}`);
       if (domEl) {
          const elRect = domEl.getBoundingClientRect();
          if (xMin < (elRect.left - dragBox.rectLeft + elRect.width) && xMax > (elRect.left - dragBox.rectLeft) && 
              yMin < (elRect.top - dragBox.rectTop + elRect.height) && yMax > (elRect.top - dragBox.rectTop)) {
             elementsToSelect.push(rung.output.id);
          }
       }
    }

    if (elementsToSelect.length > 0) {
      setSelectedElements({ rungId: rung.id, ids: elementsToSelect });
      setSelectedItem(null);
    }
    
    setDragBox(null);
  };

  const handleDragStartExisting = (e, sourceRungId, id, type, group, tag, branchId = null, pathIdx = null) => {
    e.dataTransfer.setData('type', type); e.dataTransfer.setData('group', group);
    e.dataTransfer.setData('sourceRungId', sourceRungId); e.dataTransfer.setData('sourceId', id);
    e.dataTransfer.setData('tag', tag || '');
    e.dataTransfer.setData('sourceBranchId', branchId || '');
    e.dataTransfer.setData('sourcePath', pathIdx === null ? '' : pathIdx);
  };

  const handleRungDrop = (e, targetRungId) => {
    const sourceRungId = e.dataTransfer.getData('application/x-plc-rung');
    if (!sourceRungId || sourceRungId === String(targetRungId)) return;
    e.preventDefault();
    setRungs(previous => {
      const next = [...previous];
      const sourceIndex = next.findIndex(rung => String(rung.id) === sourceRungId);
      const targetIndex = next.findIndex(rung => String(rung.id) === String(targetRungId));
      if (sourceIndex < 0 || targetIndex < 0) return previous;
      const [moved] = next.splice(sourceIndex, 1);
      next.splice(sourceIndex < targetIndex ? targetIndex - 1 : targetIndex, 0, moved);
      return next;
    });
    setMovedRungId(sourceRungId);
    window.setTimeout(() => setMovedRungId(null), 450);
    setDraggedRungId(null);
    setRungDropId(null);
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
      newType: type, newGroup: group === 'contact' ? 'input' : group, existingTag: tag
    });
  };

  const chooseInstruction = (type) => {
    if (!instructionMenu) return;
    const { selection } = instructionMenu;
    const targetRung = rungs.find(r => String(r.id) === String(selection.rungId));
    
    const isOutputInst = ['MOVE', 'ADD', 'SUB', 'MUL', 'DIV', 'CNT', 'CNTR'].includes(type);
    const targetGroup = isOutputInst ? 'output' : 'input';

    let finalInsertIndex = 0;
    if (targetGroup === 'output') {
      finalInsertIndex = 0;
    } else {
      if (selection.type === 'append_or_output') finalInsertIndex = (targetRung.elements || []).length;
      else if (selection.type === 'zone') finalInsertIndex = selection.index;
      else if (selection.type === 'element') {
        let currentList = [];
        if (!selection.branchId) currentList = targetRung.elements || [];
        else {
          const findBranch = (els) => {
            for (let e of els) {
              if (String(e.id) === String(selection.branchId)) return e;
              if (e.type === 'BRANCH') { const found = findBranch(e.branches.flat()); if (found) return found; }
            } return null;
          };
          const branch = findBranch(targetRung.elements || []);
          if (branch) currentList = branch.branches[selection.targetPath] || [];
        }
        const currentIndex = currentList.findIndex(e => String(e.id) === String(selection.elementId));
        finalInsertIndex = currentIndex !== -1 ? currentIndex + 1 : 0;
      }
    }

    const newElementId = generateUniqueId(type.toLowerCase());
    executeMatrixTransaction({
      sourceRungId: null, sourceId: null, sourceBranchId: null, sourcePath: null,
      targetRungId: selection.rungId, insertIndex: finalInsertIndex,
      targetPath: selection.targetPath, targetBranchId: selection.branchId,
      newType: type, newGroup: targetGroup, newElementId
    });
    setInstructionMenu(null);
    setSelectedItem({ type: 'element', rungId: selection.rungId, elementId: newElementId, isOutput: targetGroup === 'output', isEditing: false });
  };

  // --- FUNGSI BARU UNTUK KALKULASI ALIRAN DAYA LOKAL YANG AKURAT ---
  const evaluateWirePowers = (elements, initialPower) => {
    const wires = [initialPower];
    let current = initialPower;
    (elements || []).forEach(el => {
      if (['NO', 'NC', 'P', 'N'].includes(el.type)) {
        const tagVal = el.tag ? Boolean(tags?.[el.tag]?.value) : false;
        if (el.type === 'NO' || el.type === 'P') current = current && tagVal;
        else current = current && !tagVal;
      } else if (el.type === 'BRANCH') {
        let branchPasses = false;
        (el.branches || []).forEach(path => {
          const pathOutput = evaluateWirePowers(path, current);
          if (pathOutput[pathOutput.length - 1]) branchPasses = true;
        });
        current = branchPasses;
      } else {
        current = powerMap?.elements?.[el.id] || false;
      }
      wires.push(current);
    });
    return wires;
  };

  const InsertZone = ({ rungId, index, targetPath = null, branchId = null, overridePower = null }) => {
    const [isOver, setIsOver] = useState(false);
    const prefix = branchId ? `${branchId}_b${targetPath}` : `rung_${rungId}`;
    
    // Perbaikan: gunakan overridePower (dari hasil kalkulasi dinamis) jika disediakan
    const isPowered = (overridePower !== null && overridePower !== undefined) ? overridePower : powerMap.wires[`${prefix}_${index}`];
    
    const isSelected = selectedItem?.type === 'zone' && 
                       String(selectedItem?.rungId) === String(rungId) && 
                       selectedItem?.index === index && 
                       String(selectedItem?.branchId || '') === String(branchId || '') && 
                       String(selectedItem?.targetPath || '') === String(targetPath || '');

    const domId = `zone_${rungId}_${index}_${branchId || 'main'}_${targetPath || '0'}`;

    return (
      <div
        id={domId}
        onClick={(e) => { 
          e.stopPropagation(); 
          setSelectedItem({ type: 'zone', rungId, index, branchId, targetPath });
          setSelectedElements({ rungId: null, ids: [] });
          setSelectedRungs([]);
        }}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsOver(true); }}
        onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsOver(false); }}
        onDrop={(e) => { setIsOver(false); handleDropInsert(e, rungId, index, targetPath, branchId); }}
        className={`relative flex items-center justify-center h-16 shrink-0 cursor-pointer w-4 transition-all duration-150 ${isSelected || isOver ? 'z-[100]' : 'z-10'}`}
      >
        <div className={`absolute left-0 right-0 h-[2.5px] top-[31px] z-10 transition-colors duration-200 
          ${isPowered ? 'bg-green-500' : 'bg-blue-600'}`}></div>
        
        {(isOver || isSelected) && (
          <div className={`absolute inset-y-2 -inset-x-3 border-2 border-dashed rounded z-20 pointer-events-none transition-all
            ${isOver ? 'bg-blue-100/80 border-blue-500 scale-105' : 'bg-blue-50/50 border-blue-500 ring-2 ring-blue-400/30'}`}>
          </div>
        )}
      </div>
    );
  };

  const PlcSymbol = ({ type, isPowered }) => {
    const baseClass = `w-14 h-12 stroke-[2.5px] fill-none relative z-10 bg-white transition-colors duration-200 ${isPowered ? 'stroke-green-500 text-green-500' : 'stroke-blue-600 text-blue-600'}`;
    if (type === 'NO') return <svg viewBox="0 0 40 40" className={baseClass}><path d="M 0 20 H 12 M 12 10 V 30 M 28 10 V 30 M 28 20 H 40" /></svg>;
    if (type === 'NC') return <svg viewBox="0 0 40 40" className={baseClass}><path d="M 0 20 H 12 M 12 10 V 30 M 28 10 V 30 M 28 20 H 40 M 32 8 L 8 32" /></svg>;
    if (type === 'P') return (
      <svg viewBox="0 0 40 40" className={baseClass}>
        <path d="M 0 20 H 12 M 12 10 V 30 M 28 10 V 30 M 28 20 H 40" />
        <text x="20" y="24" textAnchor="middle" fontSize="12" fontWeight="900" fill="currentColor" stroke="none" fontFamily="sans-serif">P</text>
      </svg>
    );
    if (type === 'N') return (
      <svg viewBox="0 0 40 40" className={baseClass}>
        <path d="M 0 20 H 12 M 12 10 V 30 M 28 10 V 30 M 28 20 H 40" />
        <text x="20" y="24" textAnchor="middle" fontSize="12" fontWeight="900" fill="currentColor" stroke="none" fontFamily="sans-serif">N</text>
      </svg>
    );
    if (type === 'COIL') return <svg viewBox="0 0 40 40" className={baseClass}><path d="M 0 20 H 12 M 16 10 C 10 15 10 25 16 30 M 24 10 C 30 15 30 25 24 30 M 28 20 H 40" /></svg>;
    if (type === 'SET') return (
      <svg viewBox="0 0 40 40" className={baseClass}>
        <path d="M 0 20 H 12 M 16 10 C 10 15 10 25 16 30 M 24 10 C 30 15 30 25 24 30 M 28 20 H 40" />
        <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="900" fill="currentColor" stroke="none" fontFamily="sans-serif">S</text>
      </svg>
    );
    if (type === 'RESET') return (
      <svg viewBox="0 0 40 40" className={baseClass}>
        <path d="M 0 20 H 12 M 16 10 C 10 15 10 25 16 30 M 24 10 C 30 15 30 25 24 30 M 28 20 H 40" />
        <text x="20" y="24" textAnchor="middle" fontSize="11" fontWeight="900" fill="currentColor" stroke="none" fontFamily="sans-serif">R</text>
      </svg>
    );
    return <svg viewBox="0 0 40 40" className={baseClass}><path d="M 0 20 H 40" /></svg>;
  };

  const PlcBlock = ({ el, rungId, isOutput = false, path = null, branchId = null, isInputPowered = false, isOutputPowered = false }) => {
    const isColBranched = !!branchId;
    const isBoxInstruction = ['COMPARE', 'MOVE', 'ADD', 'SUB', 'MUL', 'DIV', 'CNT', 'CNTR'].includes(el.type);
    
    const pinDefinitions = {
      MOVE: [['source', 'IN'], ['target', 'OUT']],
      ADD: [['in1', 'IN1'], ['in2', 'IN2'], ['out', 'OUT']],
      SUB: [['in1', 'IN1'], ['in2', 'IN2'], ['out', 'OUT']],
      MUL: [['in1', 'IN1'], ['in2', 'IN2'], ['out', 'OUT']],
      DIV: [['in1', 'IN1'], ['in2', 'IN2'], ['out', 'OUT']],
      COMPARE: [['left', 'IN1'], ['operator', 'Operator'], ['right', 'IN2']],
      CNT: [['Output', 'Out'], ['pv', 'Target'], ['reset', 'Reset']],
      CNTR: [['Output', 'Out'], ['down', 'Dwn Trig'], ['pv', 'Target'],  ['reset', 'Reset']]
    };
    const [localTag, setLocalTag] = useState(el.tag || '');
    const [localPins, setLocalPins] = useState(() => Object.fromEntries((pinDefinitions[el.type] || []).map(([key]) => [key, el[key] ?? ''])));
    const [focusedPin, setFocusedPin] = useState(null);
    const [dropdownActiveIndex, setDropdownActiveIndex] = useState(0);
    const inputRef = useRef(null);
    const isCommittingRef = useRef(false);

    const tagNames = Object.keys(tags || {});
    const requiresBool = ['NO', 'NC', 'P', 'N', 'COIL', 'SET', 'RESET'].includes(el.type);
    
    const possibleTags = tagNames.filter(name => {
      const tagType = tags[name]?.type;
      if (requiresBool) return tagType === 'BOOL';
      if (isBoxInstruction && focusedPin) {
        const pinRequiresBool = (el.type === 'CNT' && (focusedPin === 'Output' || focusedPin === 'reset')) || 
                                (el.type === 'CNTR' && (focusedPin === 'Output' || focusedPin === 'down' || focusedPin === 'reset'));
        if (pinRequiresBool) return tagType === 'BOOL';
        if (focusedPin === 'operator') return true;
        return ['INT', 'DINT', 'REAL'].includes(tagType);
      }
      return true;
    });
    
    const isTagInList = tagNames.includes(el.tag);
    const hasCompatibleType = !el.tag || (tags[el.tag]?.type === 'BOOL');
    const isDoubleCoil = isOutput && el.type === 'COIL' && doubleCoilTags.includes(el.tag);
    const isError = el.tag && (!isTagInList || (requiresBool && !hasCompatibleType) || isDoubleCoil);
    
    const isPowered = powerMap?.elements?.[el.id] || false;
    let isSymbolPowered = isPowered;

    if (['NO', 'NC', 'P', 'N'].includes(el.type)) {
      isSymbolPowered = el.tag ? Boolean(tags?.[el.tag]?.value) : false;
    } else if ((el.type === 'SET' || el.type === 'RESET') && el.tag) {
      isSymbolPowered = isPowered || Boolean(tags?.[el.tag]?.value);
    }
    
    const isSelected = selectedItem?.type === 'element' && String(selectedItem?.elementId) === String(el.id);
    const isEditing = isSelected && selectedItem?.isEditing && !isBoxInstruction;
    
    const isBlockSelected = selectedElements.ids.includes(el.id);

    const filteredTags = useMemo(() => {
      if (!localTag) return possibleTags;
      return possibleTags.filter(t => t.toLowerCase().includes(localTag.toLowerCase()));
    }, [localTag, possibleTags]);

    useEffect(() => { setDropdownActiveIndex(0); }, [localTag]);
    useEffect(() => { setLocalTag(el.tag || ''); }, [el.tag]);

    useEffect(() => {
      if (isBoxInstruction) {
        setLocalPins(Object.fromEntries((pinDefinitions[el.type] || []).map(([key]) => [key, el[key] ?? ''])));
      }
    }, [isBoxInstruction, el]);

    useEffect(() => {
      if (isEditing && inputRef.current) {
        inputRef.current.focus();
        if (selectedItem.initialChar) {
          setLocalTag(selectedItem.initialChar);
          setSelectedItem(prev => ({ ...prev, initialChar: null }));
        } else {
          inputRef.current.select();
        }
      }
    }, [isEditing, selectedItem?.initialChar]);

    const commitFields = (fields) => {
      setRungs(prev => {
        const cloned = deepClone(prev);
        return cloned.map(r => {
          if (String(r.id) === String(rungId)) {
            if (isOutput && r.output && String(r.output.id) === String(el.id)) {
              return { ...r, output: { ...r.output, ...fields } };
            }
            const upd = (els) => (els || []).map(item => {
              if (String(item.id) === String(el.id)) return { ...item, ...fields };
              if (item.type === 'BRANCH') return { ...item, branches: (item.branches || []).map(b => upd(b)) };
              return item;
            });
            return { ...r, elements: upd(r.elements || []) };
          }
          return r;
        });
      });
    };
    
    const commitTag = (newTag) => commitFields({ tag: newTag });

    if (isBoxInstruction) {
      return (
        <div 
          id={`block-${el.id}`}
          className={`relative group flex flex-col items-stretch min-w-[130px] mx-1 z-20 rounded shadow-sm border-2 bg-white transition-all duration-200 shrink-0 cursor-grab
            ${isIncompleteInstruction(el) ? 'border-red-500 shadow-[0_0_8px_rgba(239,68,68,0.25)]' : isPowered ? 'border-green-500 shadow-[0_0_8px_rgba(34,197,94,0.4)]' : 'border-blue-600'}
            ${isSelected ? 'ring-2 ring-blue-500 ring-offset-2' : ''}
            ${isBlockSelected ? 'bg-blue-100 ring-2 ring-blue-600' : 'hover:border-blue-400'}`}
          draggable
          onDragStart={(e) => handleDragStartExisting(e, rungId, el.id, el.type, el.group || 'output', el.tag, branchId, path)}
          onClick={(e) => { 
            e.stopPropagation(); 
            setSelectedItem({ type: 'element', rungId, elementId: el.id, isOutput, branchId, targetPath: path, isEditing: false }); 
            setSelectedElements({ rungId: null, ids: [] });
            setSelectedRungs([]);
          }}
        >
          <div className="absolute -top-4 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-[60]">
            {!isOutput && el.type !== 'BRANCH' && !isColBranched && (
              <button onClick={(e) => { e.stopPropagation(); wrapWithBranch(rungId, el.id, branchId); }} className="bg-blue-100 text-blue-700 border border-blue-300 rounded px-1.5 py-0.5 text-[10px] font-bold shadow hover:bg-blue-200 cursor-pointer">Branch</button>
            )}
            <button 
              onClick={(e) => {
                e.stopPropagation();
                deleteElementAndSelectLeft(rungId, el.id, isOutput, branchId, path);
              }}
              className="bg-red-100 text-red-700 border border-red-300 rounded px-1.5 py-0.5 text-[10px] font-bold shadow hover:bg-red-200 cursor-pointer"
            >✕</button>
          </div>

          <div className="text-[11px] font-black text-center bg-slate-100 text-slate-700 py-1 border-b border-slate-200 tracking-wider flex justify-between px-2">
             <span>{el.type === 'COMPARE' ? 'CMP' : el.type}</span>
             {(el.type === 'CNT' || el.type === 'CNTR') && localPins.Output && (
               <span className="text-blue-600">CV: {counters?.[localPins.Output]?.cv ?? 0}</span>
             )}
          </div>

          <div className="flex flex-col gap-1.5 p-2 pt-3 pb-3">
            {(pinDefinitions[el.type] || []).map(([key, label]) => {
              if (key === 'operator') {
                return (
                   <div key={key} className="flex justify-between items-center gap-2">
                     <span className="text-[9px] font-bold text-slate-500">{label}</span>
                     <select 
                       value={localPins[key] || '=='}
                       onChange={(e) => {
                         setLocalPins(current => ({ ...current, [key]: e.target.value }));
                         commitFields({ [key]: e.target.value });
                       }}
                       onClick={e => e.stopPropagation()}
                       className="text-[10px] border border-slate-300 rounded p-0.5 outline-none bg-white cursor-pointer hover:border-blue-500"
                     >
                       <option value="==">==</option><option value="!=">!=</option><option value=">">&gt;</option><option value=">=">&gt;=</option><option value="<">&lt;</option><option value="<=">&lt;=</option>
                     </select>
                   </div>
                );
              }

              const val = localPins[key] ?? '';
              const isTargetPin = ['target', 'out', 'tag'].includes(key);
              
              const pinRequiresBool = (el.type === 'CNT' && (key === 'Output' || key === 'reset')) || 
                                      (el.type === 'CNTR' && (key === 'Output' || key === 'down' || key === 'reset'));
              const pinAllowedTypes = pinRequiresBool ? ['BOOL'] : ['INT', 'DINT', 'REAL'];
              const isTypeValid = !tags[val] || pinAllowedTypes.includes(tags[val].type);
              
              const isValid = val === '' || (isTargetPin ? (tagNames.includes(val) && isTypeValid) : ((tagNames.includes(val) && isTypeValid) || !isNaN(Number(val))));
              const isFocused = focusedPin === key;
              const filteredList = possibleTags.filter(t => t.toLowerCase().includes(val.toLowerCase()));

              return (
                <div key={key} className="flex justify-between items-center gap-2 relative">
                  <span className="text-[9px] font-bold text-slate-500">{label}</span>
                  <div className="relative flex-1 flex justify-end">
                     <input 
                       value={val}
                       onChange={(e) => {
                         setLocalPins(current => ({ ...current, [key]: e.target.value }));
                         setDropdownActiveIndex(0);
                       }}
                       onFocus={(e) => {
                         setFocusedPin(key);
                         e.target.select();
                       }}
                       onBlur={() => {
                         setTimeout(() => {
                           if (!isCommittingRef.current) {
                             commitFields({ [key]: localPins[key] || val });
                             setFocusedPin(null);
                           }
                         }, 150);
                       }}
                       onKeyDown={(e) => {
                         if (e.key === 'ArrowDown') {
                           e.preventDefault();
                           setDropdownActiveIndex(prev => (prev + 1) % Math.max(1, filteredList.length));
                         } else if (e.key === 'ArrowUp') {
                           e.preventDefault();
                           setDropdownActiveIndex(prev => (prev - 1 + filteredList.length) % Math.max(1, filteredList.length));
                         } else if (e.key === 'Enter') {
                           e.preventDefault();
                           let finalVal = val;
                           const isNumber = !isNaN(Number(val)) && String(val).trim() !== '';
                           if (isNumber && !isTargetPin) {
                             finalVal = val;
                           } else if (filteredList.length > 0 && dropdownActiveIndex < filteredList.length) {
                             finalVal = filteredList[dropdownActiveIndex];
                           }
                           isCommittingRef.current = true;
                           setLocalPins(c => ({...c, [key]: finalVal}));
                           commitFields({ [key]: finalVal });
                           setFocusedPin(null);
                           setTimeout(() => isCommittingRef.current = false, 200);
                           e.target.blur();
                         }
                       }}
                       onClick={e => e.stopPropagation()}
                       onMouseDown={e => e.stopPropagation()}
                       placeholder={key}
                       className={`w-16 text-[10px] p-0.5 border rounded outline-none focus:border-blue-500 text-center font-mono bg-white shadow-inner transition-colors
                         ${!val ? 'border-slate-300' : isValid ? 'border-green-400 text-green-700 bg-green-50/20' : 'border-red-400 text-red-600 bg-red-50'}`}
                     />
                     {isFocused && filteredList.length > 0 && (
                       <div className="absolute top-[100%] right-0 mt-1 w-32 bg-white border border-slate-200 shadow-xl rounded max-h-32 overflow-y-auto flex flex-col py-1 z-[9999]">
                         {filteredList.map((t, idx) => (
                           <div
                             key={t}
                             onMouseDown={(e) => {
                               e.preventDefault(); e.stopPropagation();
                               isCommittingRef.current = true;
                               setLocalPins(c => ({...c, [key]: t}));
                               commitFields({ [key]: t });
                               setFocusedPin(null);
                               setTimeout(() => isCommittingRef.current = false, 200);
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
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div 
        id={`block-${el.id}`}
        onClick={(e) => { 
          e.stopPropagation(); 
          const now = Date.now();
          const isManualDoubleClick = lastTagClickRef.current.id === el.id && (now - lastTagClickRef.current.time) < 400;
          lastTagClickRef.current = { id: el.id, time: now };
          setSelectedItem({ type: 'element', rungId, elementId: el.id, isOutput, branchId, targetPath: path, isEditing: !el.tag || isManualDoubleClick }); 
          setSelectedElements({ rungId: null, ids: [] });
          setSelectedRungs([]);
        }}
        draggable
        onDragStart={(e) => handleDragStartExisting(e, rungId, isOutput ? 'output' : el.id, el.type, el.group || 'output', el.tag, branchId, path)}
        className={`relative group flex flex-col items-center justify-center cursor-grab transition-all duration-150 shrink-0 px-1 ${isEditing ? 'z-[100]' : 'z-20'} ${isColBranched ? 'h-[84px] pb-5' : 'h-16'}
          ${isSelected ? 'ring-2 ring-blue-500 ring-offset-4 rounded-md bg-blue-50/40 scale-105' : ''}
          ${isBlockSelected ? 'ring-2 ring-blue-600 rounded-md bg-blue-100' : 'hover:scale-102'}`}
      >
        <div className={`absolute top-[31px] left-0 h-[2.5px] ${isInputPowered ? 'bg-green-500' : 'bg-blue-600'} -z-10`} style={{ right: isBoxInstruction ? '50%' : 'calc(50% + 20px)' }} />
        <div className={`absolute top-[31px] right-0 h-[2.5px] ${isOutputPowered ? 'bg-green-500' : 'bg-blue-600'} -z-10`} style={{ left: isBoxInstruction ? '50%' : 'calc(50% + 20px)' }} />

        <div className="absolute -top-4 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-[60]">
          {!isOutput && el.type !== 'BRANCH' && !isColBranched && (
            <button 
              onClick={(e) => { e.stopPropagation(); wrapWithBranch(rungId, el.id, branchId); }}
              className="bg-blue-100 text-blue-700 border border-blue-300 rounded px-1.5 py-0.5 text-[10px] font-bold shadow hover:bg-blue-200 cursor-pointer"
            >Branch</button>
          )}
          <button 
            onClick={(e) => {
              e.stopPropagation();
              deleteElementAndSelectLeft(rungId, el.id, isOutput, branchId, path);
            }}
            className="bg-red-100 text-red-700 border border-red-300 rounded px-1.5 py-0.5 text-[10px] font-bold shadow hover:bg-red-200 cursor-pointer"
          >✕</button>
        </div>
        {isColBranched && el.type !== 'BRANCH' && !isOutput && (
          <button 
            onClick={(e) => { e.stopPropagation(); wrapWithBranch(rungId, el.id, branchId); }} 
            className="absolute bottom-0 left-1/2 -translate-x-1/2 w-5 h-5 bg-blue-50 text-blue-600 rounded-full border border-blue-300 flex items-center justify-center text-[14px] leading-none font-bold shadow-sm hover:bg-blue-200 z-[60] opacity-0 group-hover:opacity-100 cursor-pointer"
            title="Tambah branch pada kontak ini"
          >
            <span className="-mt-[1px]">+</span>
          </button>
        )}

        <PlcSymbol type={el.type} isPowered={isSymbolPowered} />

        {isEditing ? (
          <div className="absolute top-[44px] z-[100] flex flex-col items-center">
            <input
              ref={inputRef}
              value={localTag}
              onChange={e => setLocalTag(e.target.value)}
              onBlur={() => {
                setTimeout(() => {
                  if (!isCommittingRef.current) {
                    commitTag(localTag);
                    setSelectedItem(prev => (prev ? { ...prev, isEditing: false } : null));
                  }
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
                  isCommittingRef.current = true;
                  setLocalTag(finalVal);
                  commitTag(finalVal);
                  setSelectedItem(prev => ({ ...prev, isEditing: false }));
                  setTimeout(() => isCommittingRef.current = false, 200);
                  setTimeout(() => window.dispatchEvent(new CustomEvent('plc-move-right')), 50);
                } else if (e.key === 'Escape') {
                  setLocalTag(el.tag || '');
                  setSelectedItem(prev => ({ ...prev, isEditing: false }));
                }
              }}
              className={`text-[10px] font-mono font-bold text-center bg-white border outline-none w-24 px-1 py-0.5 shadow-md rounded
                ${isError ? 'text-red-500 border-red-500 ring-1 ring-red-200' : 'text-blue-700 border-blue-500'}`}
            />

            {filteredTags.length > 0 && (
              <div className="absolute top-[22px] w-32 bg-white border border-slate-200 shadow-2xl rounded max-h-48 overflow-y-auto flex flex-col py-1 z-[9999]">
                {filteredTags.map((t, idx) => (
                  <div
                    key={t}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      isCommittingRef.current = true;
                      setLocalTag(t);
                      commitTag(t);
                      setSelectedItem(prev => (prev ? { ...prev, isEditing: false } : null)); 
                      setTimeout(() => isCommittingRef.current = false, 200);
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
              setSelectedItem({ type: 'element', rungId, elementId: el.id, isOutput, branchId, targetPath: path, isEditing: true });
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

  const isEditingElementInside = (els, targetId) => {
    return els.some(c => 
      String(c.id) === String(targetId) || 
      (c.type === 'BRANCH' && isEditingElementInside(c.branches.flat(), targetId))
    );
  };

  // Perbaikan Signature BranchBlock agar menerima pasokan daya input
  const BranchBlock = ({ el, rungId, isFirst = false, isNested = false, isFirstInPath = false, isLastInPath = false, mergeRight = false, isInputPowered = false, isOutputPowered = false }) => {
    const branches = el.branches || [[], []];
    const pathCount = branches.length;
    const maxElementsInPath = Math.max(...branches.map(p => (p || []).length), 0);
    const isSingleColumn = maxElementsInPath <= 1;
    
    // Perbaikan: kalkulasi manual untuk fallback logikal jika state dari powerMap internal tidak tervalidasi atau undefined (bug yang menyebabkan jalur biru)
    const pathPowers = branches.map(path => evaluateWirePowers(path, isInputPowered));

    return (
      <div 
        id={`block-${el.id}`}
        onClick={(e) => { 
          e.stopPropagation(); 
          setSelectedItem({ type: 'element', rungId, elementId: el.id, isOutput: false }); 
          setSelectedElements({ rungId: null, ids: [] });
          setSelectedRungs([]);
        }}
        className={`relative flex flex-col group/branch py-0 my-0 cursor-pointer rounded-lg border-0 transition-all ${isNested && isFirstInPath ? '-ml-4' : ''} ${mergeRight ? '-mr-4' : ''} ${isNested && isLastInPath ? 'flex-1' : ''} ${!isSingleColumn ? 'pb-5' : ''}
          ${selectedItem?.elementId === el.id ? 'ring-2 ring-dashed ring-blue-400 bg-blue-50/20' : ''}`}
        style={{ minWidth: '60px' }}
      >
        {branches.map((branchPath, bIdx) => {
          const isPathEditing = selectedItem?.isEditing && selectedItem.type === 'element' && isEditingElementInside(branchPath || [], selectedItem.elementId);
          const isFirstRow = bIdx === 0;
          const isLastRow = bIdx === pathCount - 1;
          
          const pathEndPower = powerMap.wires[`${el.id}_b${bIdx}_${(branchPath || []).length}`] || pathPowers[bIdx][(branchPath || []).length];

          return (
            <div 
              key={bIdx}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedItem({ type: 'zone', rungId, index: branchPath?.length || 0, branchId: el.id, targetPath: bIdx });
                setSelectedElements({ rungId: null, ids: [] });
                setSelectedRungs([]);
              }}
              onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
              onDrop={(e) => { e.preventDefault(); e.stopPropagation(); handleDropInsert(e, rungId, branchPath?.length || 0, bIdx, el.id); }}
              className={`flex items-start relative min-h-[64px] ${isPathEditing ? 'z-[9999]' : 'z-20'}`}
              style={{ marginTop: isFirstRow ? 0 : '16px' }}
            >
              <button 
                onClick={(e) => { e.stopPropagation(); removeBranchPath(rungId, el.id, bIdx); }}
                className="absolute left-[-16px] top-[24px] bg-red-100 text-red-700 border border-red-300 rounded-full w-3.5 h-3.5 text-[8px] font-bold opacity-0 group-hover/branch:opacity-100 flex items-center justify-center shadow z-50 cursor-pointer"
              >-</button>

              {!isFirst && (
                <div 
                  className={`absolute left-0 w-[2.5px] -translate-x-1/2 z-0 transition-colors ${isInputPowered ? 'bg-green-500' : 'bg-blue-600'}`}
                  style={{ top: isFirstRow ? '31px' : '0', bottom: isLastRow ? 'auto' : '-16px', height: isLastRow ? '31px' : undefined }}
                ></div>
              )}

              <div 
                className={`absolute right-0 w-[2.5px] translate-x-1/2 z-0 transition-colors ${isOutputPowered ? 'bg-green-500' : 'bg-blue-600'}`}
                style={{ top: isFirstRow ? '31px' : '0', bottom: isLastRow ? 'auto' : '-16px', height: isLastRow ? '31px' : undefined }}
              ></div>

              {isFirst && (
                <div className={`absolute top-[31px] left-[-34px] w-[34px] h-[2.5px] ${isInputPowered ? 'bg-green-500' : 'bg-blue-600'} z-0`} />
              )}

              <InsertZone rungId={rungId} index={0} targetPath={bIdx} branchId={el.id} overridePower={pathPowers[bIdx][0]} />
              
              {(branchPath || []).map((child, i) => {
                const isFirstInPath = i === 0;
                const isLastInPath = i === branchPath.length - 1;
                const nextElement = isLastInPath ? null : branchPath[i + 1];
                const shouldMergeRight = isLastInPath || (nextElement && nextElement.type === 'BRANCH');
                
                // Gunakan pathPowers sebagai fail-safe dari perhitungan dinamis lokal
                const inputPower = powerMap.wires[`${el.id}_b${bIdx}_${i}`] || pathPowers[bIdx][i];
                const outputPower = powerMap.wires[`${el.id}_b${bIdx}_${i + 1}`] || pathPowers[bIdx][i + 1];

                return (
                  <React.Fragment key={child.id}>
                    {child.type === 'BRANCH' ? 
                      <BranchBlock el={child} rungId={rungId} isFirst={isFirst && isFirstInPath} isNested={true} isFirstInPath={isFirstInPath} isLastInPath={isLastInPath} mergeRight={shouldMergeRight} isInputPowered={inputPower} isOutputPowered={outputPower} /> : 
                      <PlcBlock el={child} rungId={rungId} path={bIdx} branchId={el.id} isInputPowered={inputPower} isOutputPowered={outputPower} />
                    }
                    <InsertZone rungId={rungId} index={i + 1} targetPath={bIdx} branchId={el.id} overridePower={pathPowers[bIdx][i + 1]} />
                  </React.Fragment>
                );
              })}

              {(!branchPath || branchPath.length === 0 || branchPath[branchPath.length - 1].type !== 'BRANCH') && (
                <div className="flex-1 relative h-[64px] min-w-0">
                  <div className={`absolute left-0 right-0 top-[31px] h-[2.5px] z-0 transition-colors ${
                    pathEndPower ? 'bg-green-500' : 'bg-blue-600'
                  }`}></div>
                </div>
              )}
            </div>
          );
        })}

        {!isSingleColumn && (
          <button 
            onClick={(e) => { e.stopPropagation(); addBranchPath(rungId, el.id); }}
            className="absolute -bottom-3 left-1/2 transform -translate-x-1/2 bg-white text-blue-600 rounded-full w-6 h-6 border-2 border-blue-400 font-bold flex items-center justify-center shadow z-50 cursor-pointer hover:bg-blue-200 hover:scale-110 transition-transform"
            title="Tambah Jalur Paralel Baru"
          ><span className="-mt-[1px] text-[16px] leading-none">+</span></button>
        )}
      </div>
    );
  };

  const SmartEndWireZone = ({ rung, isEndPowered }) => {
    const [isOver, setIsOver] = useState(false);
    const isSelected = selectedItem?.type === 'append_or_output' && String(selectedItem?.rungId) === String(rung.id);
    const domId = `zone_append_${rung.id}`; 

    return (
      <div
        id={domId} 
        onClick={(e) => { 
          e.stopPropagation(); 
          setSelectedItem({ type: 'append_or_output', rungId: rung.id }); 
          setSelectedElements({ rungId: null, ids: [] });
          setSelectedRungs([]);
        }}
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
        <div className={`absolute left-0 right-0 h-[2.5px] top-[31px] z-10 transition-colors duration-200 ${isEndPowered ? 'bg-green-500' : 'bg-blue-600'}`}></div>
        {(isOver || isSelected) && (
          <div className="absolute inset-y-2 inset-x-2 border-2 border-dashed border-blue-500 bg-blue-100/30 rounded z-20 pointer-events-none"></div>
        )}
      </div>
    );
  };

  return (
    <div ref={workspaceContainerRef} tabIndex={0} className="flex-1 bg-[#fbfcfd] p-6 pt-0 overflow-auto relative h-full outline-none select-none" onClick={() => setSelectedItem(null)}>
      <div className="min-w-max pb-20">
        
        {/* Sticky Header */}
        <div className="flex justify-between items-center p-3 bg-slate-50 border-b border-slate-200 sticky top-0 left-0 right-0 z-[100] shadow-sm">
          <div className="flex flex-col">
            <h2 className="font-bold text-slate-800 text-sm uppercase tracking-wide">WORKSPACE</h2>
            <p className="text-[10px] text-slate-500 mt-0.5">Hotkeys: [C] NO | [V] NC | [P] P-Trig | [N] N-Trig | [O] Coil | [S] SET | [U] RESET | [B] Branch | [Ctrl+A] Seluruh Rung | [Ctrl+Z/Y] Undo/Redo</p>
          </div>
          <div className="flex gap-2">
            {clipboard?.type && <button onClick={pasteClipboard} className="px-3 py-1.5 bg-slate-200 text-slate-700 rounded text-xs font-bold hover:bg-slate-300 transition-colors">Paste {clipboard.type} ({clipboard.data.length})</button>}
            <button onClick={(e) => { e.currentTarget.blur(); addRung(); }} className="px-3 py-1.5 bg-blue-600 text-white rounded text-xs font-bold shadow-sm hover:bg-blue-700 transition-colors">+ Add Rung</button>
          </div>
        </div>

        <div className="flex flex-col gap-8">
          {(rungs || []).map((rung, index) => {
            const hasCoilError = rung.output && rung.output.type === 'COIL' && doubleCoilTags.includes(rung.output.tag);
            const railColorLeft = hasCoilError ? 'bg-red-500 shadow-[2px_0_5px_#ef4444]' : 'bg-green-500 shadow-[2px_0_5px_#22c55e]';
            const railColorRight = hasCoilError ? 'bg-red-500 shadow-[-2px_0_5px_#ef4444]' : 'bg-blue-500 shadow-[-2px_0_5px_#3b82f6]';
            const hasIncomplete = rungHasIncompleteComponent(rung);
            const isActiveRung = String(selectedItem?.rungId) === String(rung.id) || selectedRungs.includes(rung.id) || selectedElements.rungId === rung.id;

            // Mengeksekusi fall-back dinamis untuk garis terluar
            const mainRungWires = evaluateWirePowers(rung.elements, true);
            const isEndPowered = powerMap.outputs[rung.id] || mainRungWires[mainRungWires.length - 1];

            return (
              <div
                key={rung.id}
                onDragOver={(e) => {
                  if (Array.from(e.dataTransfer.types).includes('application/x-plc-rung')) {
                    e.preventDefault();
                    setRungDropId(rung.id);
                  }
                }}
                onDragLeave={() => setRungDropId(current => String(current) === String(rung.id) ? null : current)}
                onDrop={(e) => handleRungDrop(e, rung.id)}
                
                className={`w-full flex flex-col relative min-h-[140px] bg-white border shadow-sm rounded-lg transition-all duration-200 focus-within:z-[150]
                  ${isActiveRung ? 'z-[50]' : 'z-10'}
                  ${String(rungDropId) === String(rung.id) ? 'border-blue-500 -translate-y-1 ring-2 ring-blue-200' : selectedRungs.includes(rung.id) ? 'border-blue-400 ring-2 ring-blue-300/50' : hasIncomplete ? 'border-red-300' : 'border-slate-200'}
                  ${String(movedRungId) === String(rung.id) ? 'animate-pulse' : ''}`}
              >
                <div className={`border-b px-4 py-2 flex justify-between items-center z-30 rounded-t-lg sticky left-0 ${hasIncomplete ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'} ${selectedRungs.includes(rung.id) ? 'bg-blue-100/60 border-blue-300' : ''}`}
                     onClick={(e) => {
                       if (e.shiftKey || e.ctrlKey) {
                         setSelectedRungs(prev => prev.includes(rung.id) ? prev.filter(id => id !== rung.id) : [...prev, rung.id]);
                         setSelectedItem(null);
                       } else {
                         setSelectedRungs([rung.id]);
                         setSelectedItem({ type: 'append_or_output', rungId: rung.id });
                       }
                       setSelectedElements({ rungId: null, ids: [] });
                     }}
                >
                  <div className="flex items-center gap-2">
                    <button
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('application/x-plc-rung', String(rung.id));
                        setDraggedRungId(rung.id);
                      }}
                      onDragEnd={() => { setDraggedRungId(null); setRungDropId(null); }}
                      className="cursor-move text-slate-400 hover:text-blue-600 flex items-center justify-center h-6 w-6 rounded hover:bg-blue-50 transition-colors"
                      title="Drag to reorder"
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="12" r="1"></circle><circle cx="9" cy="5" r="1"></circle><circle cx="9" cy="19" r="1"></circle><circle cx="15" cy="12" r="1"></circle><circle cx="15" cy="5" r="1"></circle><circle cx="15" cy="19" r="1"></circle></svg>
                    </button>
                    <span className={`font-bold font-mono text-sm tracking-widest ${hasIncomplete ? 'text-red-600' : selectedRungs.includes(rung.id) ? 'text-blue-800' : 'text-slate-600'}`}>RUNG {String(index).padStart(2, '0')}</span>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={(e) => { e.stopPropagation(); setClipboard({ type: 'rungs', data: [deepClone(rung)] }); }} className="text-[10px] bg-white text-slate-600 px-2 py-1 border border-slate-300 hover:bg-slate-100 rounded transition-colors shadow-sm">Copy</button>
                    <button onClick={() => removeRung(rung.id)} className="text-[10px] bg-white text-slate-600 px-2 py-1 border border-slate-300 hover:bg-red-100 hover:text-red-700 rounded transition-colors shadow-sm">Delete</button>
                  </div>
                </div>

                <div 
                  className="flex-1 relative flex overflow-visible min-h-[120px] py-8 select-none"
                  onMouseDown={(e) => handleDragBoxStart(e, rung.id)}
                  onMouseMove={(e) => handleDragBoxMove(e, rung.id)}
                  onMouseUp={(e) => handleDragBoxEnd(e, rung)}
                  onMouseLeave={(e) => handleDragBoxEnd(e, rung)}
                >
                  {dragBox && dragBox.rungId === rung.id && (
                    <div 
                      className="absolute bg-blue-500/20 border border-blue-500 z-[200] pointer-events-none"
                      style={{
                        left: Math.min(dragBox.startX, dragBox.currentX),
                        top: Math.min(dragBox.startY, dragBox.currentY),
                        width: Math.abs(dragBox.currentX - dragBox.startX),
                        height: Math.abs(dragBox.currentY - dragBox.startY)
                      }}
                    />
                  )}

                  <div className={`w-[3px] sticky left-0 z-20 transition-colors duration-300 ${railColorLeft}`}></div>

                  <div className="flex-1 flex items-start pl-4 pr-8 relative min-w-max">
                    <div className="absolute left-0 right-0 h-[2.5px] bg-blue-600 z-0 top-[31px] pointer-events-none"></div>

                    <div className="flex items-start z-10 min-w-max bg-transparent pointer-events-none *:pointer-events-auto">
                      {(rung.elements || []).map((el, i) => {
                        const inputPower = powerMap.wires[`rung_${rung.id}_${i}`] || mainRungWires[i];
                        const outputPower = powerMap.wires[`rung_${rung.id}_${i + 1}`] || mainRungWires[i + 1];
                        const nextElement = i === rung.elements.length - 1 ? null : rung.elements[i + 1];
                        const shouldMergeRight = nextElement && nextElement.type === 'BRANCH';
                        
                        return (
                          <React.Fragment key={el.id}>
                            {i === 0 && <InsertZone rungId={rung.id} index={0} overridePower={mainRungWires[0]} />}
                            {el.type === 'BRANCH' ? 
                              <BranchBlock el={el} rungId={rung.id} isFirst={i === 0} isNested={false} mergeRight={shouldMergeRight} isInputPowered={inputPower} isOutputPowered={outputPower} /> : 
                              <PlcBlock el={el} rungId={rung.id} isInputPowered={inputPower} isOutputPowered={outputPower} />
                            }
                            <InsertZone rungId={rung.id} index={i + 1} overridePower={mainRungWires[i + 1]} />
                          </React.Fragment>
                        );
                      })}
                      </div>
                      <div className="pointer-events-auto flex-1 flex">
                         <SmartEndWireZone rung={rung} isEndPowered={isEndPowered} />
                      </div>

                      {rung.output && (
                        <div className="z-20 bg-transparent px-2 sticky right-2 flex items-start pointer-events-none *:pointer-events-auto">
                          <PlcBlock el={rung.output} rungId={rung.id} isOutput={true} isInputPowered={isEndPowered} isOutputPowered={powerMap?.elements?.[rung.output.id]} />
                        </div>
                      )}
                    </div>
                  <div className={`w-[3px] sticky right-0 z-20 transition-colors duration-300 ${railColorRight}`}></div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <InstructionMenuPortal instructionMenu={instructionMenu} setInstructionMenu={setInstructionMenu} instructionInputRef={instructionInputRef} chooseInstruction={chooseInstruction} />
    </div>
  );
};

export default LadderWorkspace;