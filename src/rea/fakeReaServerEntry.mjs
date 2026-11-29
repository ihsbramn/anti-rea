import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const config = JSON.parse(process.env.FAKE_REA_CONFIG || '{}');

const TOOLS = [
  'binary_session',
  'open_binary',
  'close_binary',
  'list_procedures',
  'search_strings',
  'list_strings',
  'xrefs',
  'analyze_function',
  'inspect_analysis_settings',
  'inspect_binary_layout',
  'inspect_with_objdump',
  'execute_rizin_command',
  'inspect_artifact',
  'inspect_binary_hardening',
  'inspect_native_exports',
  'inspect_native_initializers',
  'inspect_byte_entropy',
  'inspect_elf_notes',
  'inspect_elf_dependencies',
  'inspect_elf_unwind_ranges',
  'inspect_dwarf_units',
  'inspect_macho',
  'inspect_macho_function_starts',
  'inspect_signature',
  'start_rizin_debug_session',
  'rizin_debug_command',
  'rizin_debug_session_status',
  'close_rizin_debug_session',
  'capture_process_scenario',
  'export_evidence_bundle',
  'get_evidence_bundle',
];

const counters = {};

const server = new McpServer({ name: 'fake-rea', version: '0.0.0' });

for (const name of TOOLS) {
  server.tool(name, {}, async () => {
    const delay = config.delaysMs?.[name];
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));

    const error = config.errors?.[name];
    if (error) {
      return {
        isError: true,
        content: [
          {
            type: 'text',
            text: JSON.stringify({ code: error.code, message: `fake ${name} unavailable` }),
          },
        ],
      };
    }

    const sequence = config.sequences?.[name];
    let structured;
    if (sequence) {
      const index = counters[name] ?? 0;
      structured = sequence[Math.min(index, sequence.length - 1)];
      counters[name] = index + 1;
    } else {
      structured = config.responses?.[name] ?? { ok: true };
    }
    return {
      content: [{ type: 'text', text: JSON.stringify(structured) }],
      structuredContent: structured,
    };
  });
}

await server.connect(new StdioServerTransport());
