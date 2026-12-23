import { useHeadlessSelect } from '@editora/ui-react';

export default function PlanSelect() {
  const select = useHeadlessSelect({ name: 'plan', placeholder: 'Choose a plan' });
  return (
    <>
      <label htmlFor="plan">Plan</label>
      <button id="plan" ref={select.triggerRef} className="rounded-md border px-3"><span data-select-value /></button>
      <div ref={select.listboxRef} hidden className="rounded-md border bg-white p-1 shadow">
        <div data-option data-value="free" className="data-[highlighted]:bg-gray-100">Free</div>
        <div data-option data-value="pro" className="data-[highlighted]:bg-gray-100">Pro</div>
      </div>
    </>
  );
}
