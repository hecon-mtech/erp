import catalog from './operations.json' with { type: 'json' };
import { newAsyncContext } from 'quickjs-emscripten';

const byName = new Map(catalog.map((op) => [op.operation, op]));

export function search(query) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const ranked = catalog.map((op) => {
    const haystack = [op.operation, op.description, op.requirement, op.path, ...(op.aliases ?? [])]
      .join(' ')
      .toLowerCase();
    const score = words.reduce((n, w) => n + Number(haystack.includes(w)), 0);
    return { op, score: score + (query === op.operation ? 100 : 0) };
  });
  return ranked
    .filter((x) => x.score || !words.length)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.op);
}

function envelope(operation, status, message, requiredFields = [], result = null, error = null) {
  return { operation, status, message, requiredFields, result, error };
}
function fail(operation, code, message) {
  return envelope(operation, 'error', message, [], null, { code, message });
}
async function call(command, send) {
  const name = command?.operation ?? null,
    op = byName.get(name);
  if (!op) return envelope(name, 'needs_input', '처리할 업무를 선택해 주세요.', ['operation']);
  const args = command.arguments;
  if (!args || typeof args !== 'object' || Array.isArray(args))
    return fail(name, 'invalid_arguments', 'arguments 객체가 필요합니다.');
  const missing = op.required.filter((k) => args[k] == null || args[k] === '');
  for (const [k, v] of Object.entries(args)) {
    if (!Object.hasOwn(op.fields, k)) return fail(name, 'unknown_field', '정의되지 않은 인자: ' + k);
    if (v == null) continue;
    const t = op.fields[k];
    if (
      !(t === 'array'
        ? Array.isArray(v)
        : t === 'integer'
          ? Number.isSafeInteger(v) && v >= (op.minimums?.[k] ?? 1)
          : typeof v === t)
    )
      return fail(name, 'invalid_type', k + ' 자료형은 ' + t + '입니다.');
  }
  for (const [field, schema] of Object.entries(op.elements ?? {})) {
    for (const [index, item] of (args[field] ?? []).entries()) {
      if (!item || typeof item !== 'object' || Array.isArray(item))
        return fail(name, 'invalid_type', field + ' 항목에는 객체가 필요합니다.');
      for (const key of schema.required) {
        if (item[key] == null || item[key] === '') missing.push(field + '[' + index + '].' + key);
      }
    }
  }
  if (name === 'meal.compare' && args.groups == null) {
    for (const key of ['name','date','meal']) if (!args[key]) missing.push(key);
  }
  if (name === 'plan.create' && args.previousVersionId && !args.changeReason)
    missing.push('changeReason');
  if (name === 'plan.edit' && !args.items && !args.assessmentIds)
    missing.push('items 또는 assessmentIds');
  if (name === 'meal.record' && ['provided','not_provided','not_applicable'].includes(args.status)) {
    const keys=args.status==='provided'?['actualDiet','actualHelp','intake']:['reason'];
    for (const key of keys) if (args[key]==null || args[key]==='') missing.push(key);
  }
  if (missing.length)
    return envelope(name, 'needs_input', '다음 항목을 알려주세요: ' + missing.join(', '), missing);
  const body = { ...args };
  const path = op.path.replace(/\{(\w+)\}/g, (_, key) => {
    delete body[key];
    return encodeURIComponent(args[key]);
  });
  const query = new URLSearchParams();
  if (op.method === 'GET') for (const [key, v] of Object.entries(body)) query.set(key, String(v));
  try {
    const res = await send(path + (query.size ? '?' + query : ''), {
      method: op.method,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
      headers: {
        'content-type': 'application/json',
        accept: 'application/json'
      },
      body: op.method === 'GET' ? undefined : JSON.stringify(body)
    });
    const value = await res.json();
    if (!res.ok)
      return fail(
        name,
        value.error?.code || 'http_' + res.status,
        value.error?.message || '요청을 확인해 주세요.'
      );
    if (name === 'meal.compare' && value.unresolved) {
      const {kind,name,people}=value.unresolved;
      let message='등록된 이름을 찾지 못했습니다. 이름을 다시 알려주세요.';
      if(kind==='ambiguous')message=`${name} 동명이인이 있습니다. 생년월일로 선택해 주세요.`;
      if(kind==='similar')message=people.length===1
        ? `혹시 ${people[0].name} 어르신을 말씀하셨나요?`
        : `‘${name}’과 비슷한 이름이 있습니다. 어느 분을 말씀하셨나요?`;
      return envelope(name, 'needs_input', message, [people.length?'residentId':'name'], value);
    }
    return envelope(name, 'success', op.description + ' 처리 완료', [], value);
  } catch {
    return fail(
      name,
      'response_unavailable',
      '서버 응답을 확인할 수 없습니다. 쓰기 재시도에는 같은 requestId를 사용하세요.'
    );
  }
}

// Guest JavaScript can compose registered operations; host credentials and network stay outside the VM.
export async function executeWithTransport(code, send) {
  const ctx = await newAsyncContext();
  const deadline = Date.now() + 30000;
  ctx.runtime.setMemoryLimit(24 * 1024 * 1024);
  ctx.runtime.setMaxStackSize(512 * 1024);
  ctx.runtime.setInterruptHandler(() => Date.now() > deadline);
  let calls = 0;
  try {
    ctx
      .newAsyncifiedFunction('invoke', async (input) => {
        if (++calls > 32 || Date.now() > deadline) throw new Error('호출 한도를 초과했습니다.');
        const value = await call(JSON.parse(ctx.getString(input)), send);
        return ctx.newString(JSON.stringify(value));
      })
      .consume((fn) => ctx.setProp(ctx.global, 'invoke', fn));
    const result = await ctx.evalCodeAsync(`
      const call = input => JSON.parse(invoke(JSON.stringify(input)));
      JSON.stringify((() => { ${code}\n })())
    `);
    const encoded = ctx.unwrapResult(result).consume((handle) => ctx.getString(handle));
    if (!encoded) throw new Error('return으로 처리 결과를 반환해 주세요.');
    return JSON.parse(encoded);
  } finally {
    ctx.dispose();
  }
}
