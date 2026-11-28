import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { search, execute } from './runtime.mjs';

const server = new McpServer({ name: 'mtech-care', version: '1.0.0' });
function output(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value) }] };
}
server.registerTool(
  'search',
  {
    description:
      '한국어 업무어 또는 함수명으로 등록된 업무 명세를 검색합니다. 공백으로 키워드를 나눕니다.',
    inputSchema: z.object({ query: z.string().max(500) })
  },
  async ({ query }) => output(search(query))
);
server.registerTool(
  'execute',
  {
    description:
      '격리된 JS 함수 본문을 실행합니다. 동기 call({operation,arguments})의 여섯 필드 응답을 확인하고 return으로 반환하세요. 쓰기마다 고유 requestId를 지정하고 재전송 시 재사용하세요.',
    inputSchema: z.object({ code: z.string().min(1).max(16000) })
  },
  async ({ code }) => output(await execute(code))
);
await server.connect(new StdioServerTransport());
