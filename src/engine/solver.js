// HELPER HARUS DI ATAS AGAR TIDAK CRASH (ReferenceError)
const deepClone = (obj) => JSON.parse(JSON.stringify(obj));

const NUMERIC_TYPES = new Set(['INT', 'DINT', 'REAL']);
const ARITHMETIC_TYPES = new Set(['ADD', 'SUB', 'MUL', 'DIV']);

const sameValue = (left, right) => Object.is(left, right);
const isNumeric = (value) => value !== '' && value !== null && Number.isFinite(Number(value));

const valuesEqual = (left, right) => isNumeric(left) && isNumeric(right) ? Number(left) === Number(right) : left === right;
const compare = (left, right, operator = '==') => {
  switch (operator) {
    case '==': case '=': return valuesEqual(left, right);
    case '!=': case '<>': return !valuesEqual(left, right);
    case '>': return Number(left) > Number(right);
    case '>=': return Number(left) >= Number(right);
    case '<': return Number(left) < Number(right);
    case '<=': return Number(left) <= Number(right);
    default: return false;
  }
};

const literalOrTag = (operand, tags) => {
  if (typeof operand !== 'string') return operand;
  const trimmed = operand.trim();
  if (Object.hasOwn(tags, trimmed)) return tags[trimmed].value;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (isNumeric(trimmed)) return Number(trimmed);
  return operand;
};

const coerceValue = (value, type) => {
  if (type === 'BOOL') return Boolean(value);
  if (NUMERIC_TYPES.has(type)) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? (type === 'REAL' ? numeric : Math.trunc(numeric)) : 0;
  }
  if (type === 'STRING') return String(value ?? '');
  return value;
};

const parseCompare = (element) => {
  if (element.right !== undefined) return { left: element.left ?? element.tag, right: element.right, operator: element.operator };
  const match = String(element.tag ?? '').match(/^\s*(.+?)\s*(>=|<=|!=|<>|==|=|>|<)\s*(.+?)\s*$/);
  return match ? { left: match[1], operator: match[2], right: match[3] } : { left: undefined, operator: '==', right: undefined };
};

const parsePair = (element, separator) => {
  const match = String(element.tag ?? '').split(separator);
  return match.length === 2 ? { left: match[0].trim(), right: match[1].trim() } : { left: undefined, right: undefined };
};

export const executeScan = (rungs, currentTags, previousMemory = {}) => {
  const updatedTags = deepClone(currentTags);
  const warnings = { missingTags: [], typeMismatches: [], invalidInstructions: [] };
  const powerMap = { elements: {}, wires: {}, outputs: {}, branchIn: {} };
  
  const nextMemory = { 
    ...previousMemory, 
    edges: { ...(previousMemory.edges || {}) },
    counters: { ...(previousMemory.counters || {}) }
  };

  const warnMissing = (name) => {
    if (name && !warnings.missingTags.includes(name)) warnings.missingTags.push(name);
  };

  const read = (name) => {
    if (!Object.hasOwn(updatedTags, name)) {
      warnMissing(name);
      return undefined;
    }
    return updatedTags[name].value;
  };

  const write = (name, value) => {
    if (!name || !Object.hasOwn(updatedTags, name)) {
      warnMissing(name);
      return false;
    }
    const coerced = coerceValue(value, updatedTags[name].type);
    if (!sameValue(updatedTags[name].value, coerced)) {
      if (typeof coerced !== typeof updatedTags[name].value && updatedTags[name].value !== null) {
        warnings.typeMismatches.push(`Tag '${name}' received mismatched type`);
      }
      updatedTags[name].value = coerced;
      return true;
    }
    return false;
  };

  const executeArithmetic = (element, power) => {
    if (!power) return;
    const pair = element.out !== undefined 
      ? { left: element.in1, right: element.in2, out: element.out } 
      : parsePair(element, '->');
      
    const val1 = Number(literalOrTag(pair.left, updatedTags)) || 0;
    const val2 = Number(literalOrTag(pair.right, updatedTags)) || 0;
    let res = 0;
    
    switch (element.type) {
      case 'ADD': res = val1 + val2; break;
      case 'SUB': res = val1 - val2; break;
      case 'MUL': res = val1 * val2; break;
      case 'DIV': res = val2 !== 0 ? val1 / val2 : 0; break;
    }
    write(pair.out, res);
  };


  const executeCounter = (output, powered) => {
    const targetTag = output.Output;
    if (!targetTag) return;
    
    const pv = Number(literalOrTag(output.pv, updatedTags)) || 0;

    if (!nextMemory.counters[targetTag]) {

      nextMemory.counters[targetTag] = { cv: pv }; 
    }
    const counterMem = nextMemory.counters[targetTag];

    if (output.type === 'CNT') {
      const resetSignal = Boolean(literalOrTag(output.reset, updatedTags));
      
      const edgeKey = `CNT_${output.id}_EDGE`;
      const prevPowered = Boolean(nextMemory.edges[edgeKey]);
      nextMemory.edges[edgeKey] = powered;
      
      if (resetSignal) {
        counterMem.cv = pv; 
      } else if (powered && !prevPowered) {
        counterMem.cv -= 1; 
      }
      

      write(targetTag, counterMem.cv <= 0); 
    } 
    else if (output.type === 'CNTR') {
      const resetSignal = Boolean(literalOrTag(output.reset, updatedTags));
      
      // Deteksi UP dan DOWN signal dari tag jika tersedia. 
      const edgeKey = `CNT_${output.id}_EDGE`;
      const prevPowered = Boolean(nextMemory.edges[edgeKey]);
      nextMemory.edges[edgeKey] = powered;
      const upSignal = output.up !== undefined ? Boolean(literalOrTag(output.up, updatedTags)) : false; 
      const downSignal = output.down !== undefined ? Boolean(literalOrTag(output.down, updatedTags)) : powered; 
      
      const upEdgeKey = `CNTR_${output.id}_UP`;
      const downEdgeKey = `CNTR_${output.id}_DOWN`;
      
      const prevUp = Boolean(nextMemory.edges[upEdgeKey]);
      const prevDown = Boolean(nextMemory.edges[downEdgeKey]);
      
      nextMemory.edges[upEdgeKey] = upSignal;
      nextMemory.edges[downEdgeKey] = downSignal;
      
      if (resetSignal) {
        counterMem.cv = 0; 
      } else {
        if (powered && !prevPowered) counterMem.cv += 1;
        // if (upSignal && !prevUp) counterMem.cv += 1;   
        if (downSignal && !prevDown) counterMem.cv -= 1; 
      }
      
      // Sama seperti CNT, aktif ketika menyentuh 0 (sesuai unit test "triggers when 0")
      write(targetTag, counterMem.cv >= pv); 
    }
  };


  const evaluateElements = (elements, currentPower, pathKey) => {
    let elementPower = currentPower;
    for (let i = 0; i < elements.length; i++) {
      const element = elements[i];
      const elementPath = `${pathKey}_${i}`;
      powerMap.elements[element.id] = elementPower;

      if (element.type === 'BRANCH') {
        powerMap.branchIn[element.id] = elementPower;
        elementPower = (element.branches || []).some((branch, branchIndex) => 
          evaluateElements(branch, elementPower, `${elementPath}_b${branchIndex}`)
        );
      } else if (element.type === 'NO') {
        elementPower = elementPower && Boolean(read(element.tag));
      } else if (element.type === 'NC') {
        elementPower = elementPower && !Boolean(read(element.tag));
      } else if (element.type === 'P') {
        const tagValue = Boolean(read(element.tag));
        const edgeKey = `P_${element.id}`;
        const prev = Boolean(nextMemory.edges[edgeKey]);
        nextMemory.edges[edgeKey] = tagValue;
        elementPower = elementPower && (tagValue && !prev);
      } else if (element.type === 'N') {
        const tagValue = Boolean(read(element.tag));
        const edgeKey = `N_${element.id}`;
        const prev = Boolean(nextMemory.edges[edgeKey]);
        nextMemory.edges[edgeKey] = tagValue;
        elementPower = elementPower && (!tagValue && prev);
      } else if (element.type === 'COMPARE') {
        const cmp = parseCompare(element);
        const leftVal = literalOrTag(cmp.left, updatedTags);
        const rightVal = literalOrTag(cmp.right, updatedTags);
        elementPower = elementPower && compare(leftVal, rightVal, cmp.operator);
      } else if (element.type === 'MATCH') {
        const pair = parsePair(element, '~');
        const strVal = String(literalOrTag(pair.left, updatedTags) ?? '');
        const targetStr = String(literalOrTag(pair.right, updatedTags) ?? '');
        elementPower = elementPower && strVal.includes(targetStr);
      }

      powerMap.wires[elementPath] = elementPower;
    }
    return elementPower;
  };

  (rungs || []).forEach((rung) => {
    const powered = evaluateElements(rung.elements, true, `rung_${rung.id}`);
    powerMap.outputs[rung.id] = powered;
    const output = rung.output;
    if (!output) return;
    powerMap.elements[output.id] = powered;
    
    switch (output.type) {
      case 'COIL': write(output.tag, powered); break;
      case 'SET': if (powered) write(output.tag, true); break;
      case 'RESET': 
        if (powered) {
          write(output.tag, false); 
          if (nextMemory.counters && nextMemory.counters[output.tag] !== undefined) {
             delete nextMemory.counters[output.tag];
          }
        }
        break;
      case 'MOVE': {
        if (powered) {
          const pair = output.source !== undefined ? { left: output.source, right: output.destination ?? output.target } : parsePair(output, '->');
          if (!pair.left || !pair.right) warnings.invalidInstructions.push('MOVE: IN and OUT required');
          else write(pair.right, literalOrTag(pair.left, updatedTags));
        }
        break;
      }
      case 'ADD':
      case 'SUB':
      case 'MUL':
      case 'DIV':
        executeArithmetic(output, powered);
        break;
      case 'CNT':
      case 'CNTR': 
        executeCounter(output, powered);
        break;
    }
  });

  return { updatedTags, powerMap, warnings, memory: nextMemory };
};