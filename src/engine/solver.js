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
    if (!Object.hasOwn(updatedTags, name)) { warnMissing(name); return undefined; }
    return updatedTags[name].value;
  };

  const write = (name, value) => {
    if (!name || !Object.hasOwn(updatedTags, name)) { warnMissing(name); return false; }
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
    const pair = element.out !== undefined ? { left: element.in1, right: element.in2, out: element.out } : parsePair(element, '->');
    const val1 = Number(literalOrTag(pair.left, updatedTags)) || 0;
    const val2 = Number(literalOrTag(pair.right, updatedTags)) || 0;
    let res = 0;
    
    switch (element.type) {
      case 'ADD': res = val1 + val2; break;
      case 'SUB': res = val1 - val2; break;
      case 'MUL': res = val1 * val2; break;
      case 'DIV': 
        res = val2 !== 0 ? val1 / val2 : 0;
        if (!Number.isInteger(res)) res = Number(res.toFixed(6)); 
        break;
    }
    write(pair.out, res);
  };

  const executeCounter = (element, power) => {
    const tag = element.tag;
    if (!tag) return;
    
    const pv = Number(literalOrTag(element.pv, updatedTags)) || 0;
    const reset = Boolean(literalOrTag(element.reset, updatedTags));

    let triggerUp = false;
    let triggerDown = false;

    if (element.type === 'CNT') {
       triggerDown = power;
    } else if (element.type === 'CNTR') {
       triggerUp = power;
       triggerDown = Boolean(literalOrTag(element.down, updatedTags));
    }

    if (nextMemory.counters[tag] === undefined) {
      nextMemory.counters[tag] = pv;
    }

    const edgeUpKey = `CNT_UP_${element.id}`;
    const edgeDownKey = `CNT_DOWN_${element.id}`;

    const prevUp = nextMemory.edges[edgeUpKey];
    const prevDown = nextMemory.edges[edgeDownKey];

    nextMemory.edges[edgeUpKey] = triggerUp;
    nextMemory.edges[edgeDownKey] = triggerDown;

    if (reset) {
      nextMemory.counters[tag] = pv;
      write(tag, false);
    } else {
      if (triggerDown && !prevDown) {
        if (nextMemory.counters[tag] > 0) nextMemory.counters[tag]--;
      }
      if (triggerUp && !prevUp) {
        nextMemory.counters[tag]++; 
      }
    }

    const done = nextMemory.counters[tag] <= 0;
    write(tag, done);
  };

  const evaluateElements = (elements, power, path) => {
    let currentPower = power;
    (elements || []).forEach((element, index) => {
      powerMap.wires[`${path}_${index}`] = currentPower;
      let elementPower = false;
      
      if (element.type === 'BRANCH') {
        powerMap.branchIn[element.id] = currentPower;
        elementPower = (element.branches || []).some((branch, branchIndex) => evaluateElements(branch, currentPower, `${element.id}_b${branchIndex}`));
      } else if (element.type === 'NO') {
        elementPower = currentPower && Boolean(read(element.tag));
      } else if (element.type === 'NC') {
        elementPower = currentPower && !Boolean(read(element.tag));
      } else if (element.type === 'P') {
        const tagValue = Boolean(read(element.tag));
        const edgeKey = `P_${element.id}`;
        const prev = nextMemory.edges[edgeKey];
        nextMemory.edges[edgeKey] = tagValue;
        elementPower = currentPower && (tagValue && !prev);
      } else if (element.type === 'N') {
        const tagValue = Boolean(read(element.tag));
        const edgeKey = `N_${element.id}`;
        const prev = nextMemory.edges[edgeKey];
        nextMemory.edges[edgeKey] = tagValue;
        elementPower = currentPower && (!tagValue && prev !== undefined && prev);
      } else if (element.type === 'COMPARE') {
        const cmp = parseCompare(element);
        elementPower = currentPower && compare(literalOrTag(cmp.left, updatedTags), literalOrTag(cmp.right, updatedTags), cmp.operator);
      } else if (element.type === 'MATCH') {
        const pair = parsePair(element, '~');
        const str = String(literalOrTag(pair.left, updatedTags) || '');
        const pattern = String(literalOrTag(pair.right, updatedTags) || '');
        elementPower = currentPower && (pattern && str.toLowerCase().includes(pattern.toLowerCase()));
      } 
      else if (ARITHMETIC_TYPES.has(element.type)) {
        executeArithmetic(element, currentPower);
        elementPower = currentPower;
      } else if (element.type === 'CNT' || element.type === 'CNTR') {
        executeCounter(element, currentPower);
        elementPower = currentPower;
      }

      powerMap.elements[element.id] = elementPower;
      currentPower = elementPower;
    });
    
    powerMap.wires[`${path}_${(elements || []).length}`] = currentPower;
    return currentPower;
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
      default: warnings.invalidInstructions.push(output.type || 'EMPTY');
    }
  });

  return { updatedTags, powerMap, warnings, memory: nextMemory };
};