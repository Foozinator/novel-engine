import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ToolReport } from './ToolReport';

describe('ToolReport', () => {
  it('renders nothing for a clean run', () => {
    const { container } = render(<ToolReport report={{ failures: [], subagents: [] }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the summary, error text, refusals and the failing subagent', () => {
    render(
      <ToolReport
        report={{
          failures: [
            { toolId: 'e', toolName: 'Edit', target: '/a/b/c/draft.md', error: 'String to replace not found', refused: false, parentToolId: 'g' },
            { toolId: 'r1', toolName: 'Read', target: '/outside.txt', refused: true },
            { toolId: 'r2', toolName: 'Read', target: '/outside.txt', refused: true },
          ],
          subagents: [{ toolId: 'g', label: 'Check chapter', outcome: 'completed' }],
        }}
      />,
    );

    expect(screen.getByText(/1 tool call failed, 2 refused\./)).toBeInTheDocument();
    expect(screen.getByText('String to replace not found')).toBeInTheDocument();
    expect(screen.getByText('×2')).toBeInTheDocument();
    expect(screen.getByText(/Read was refused 2 times\. This looks like an allowlist gap\./)).toBeInTheDocument();
    expect(screen.getByText(/Subagent: Check chapter — finished, 1 call failed or refused inside/)).toBeInTheDocument();
  });
});
