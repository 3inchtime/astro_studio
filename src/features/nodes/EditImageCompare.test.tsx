import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import EditImageCompare from "./EditImageCompare";

vi.mock("react-i18next", () => ({ useTranslation: () => ({
  t: (key: string, args?: { n: number }) => args ? `${key} ${args.n}` : key,
}) }));
vi.mock("./WorkflowImage", () => ({ default: ({ path, alt }: { path: string; alt: string }) => <img src={path} alt={alt} /> }));
afterEach(cleanup);

it("can reveal either whole image and switch the original independently of the result", () => {
  const { rerender } = render(<EditImageCompare originals={['first', 'second']} result="edited" />);
  const slider = screen.getByRole('slider', { name: 'nodes.editCompare.slider' });
  const stage = slider.parentElement!;
  expect(stage.style.getPropertyValue('--split')).toBe('50%');
  for (const value of ['0', '100']) {
    fireEvent.change(slider, { target: { value } });
    expect(stage.style.getPropertyValue('--split')).toBe(`${value}%`);
  }
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'second' } });
  expect(screen.getByAltText('nodes.editCompare.original')).toHaveAttribute('src', 'second');
  expect(screen.getByAltText('nodes.editCompare.result')).toHaveAttribute('src', 'edited');
  rerender(<EditImageCompare originals={['different']} result="edited" />);
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.getByAltText('nodes.editCompare.original')).toHaveAttribute('src', 'different');
});
