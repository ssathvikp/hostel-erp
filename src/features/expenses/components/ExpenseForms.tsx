"use client";

import { useActionState, useEffect, useState } from "react";

import { Alert, Button, Input, Modal, Select, Textarea } from "@/components/ui";
import { PAYMENT_MODE_LABELS } from "@/features/fees/options";
import { initialFormState } from "@/lib/validation/result";

import { recordExpense, voidExpense } from "../actions";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, EXPENSE_MODES } from "../options";

export function ExpenseDialog({
  today,
  isOwner,
  staff,
}: {
  today: string;
  isOwner: boolean;
  /** `attendance`: lines such as "December: 24 present · 2 absent", for information. */
  staff: readonly { id: string; name: string; attendance: readonly string[] }[];
}) {
  const [state, action, pending] = useActionState(recordExpense, initialFormState);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("groceries");
  const [staffId, setStaffId] = useState("");
  const attendance = staff.find((person) => person.id === staffId)?.attendance ?? [];
  useEffect(() => {
    if (state.status === "success") setOpen(false);
  }, [state]);
  const typed = state.status === "error" ? state.values : undefined;
  const categories = EXPENSE_CATEGORIES.filter((value) => isOwner || value !== "salary");

  return (
    <>
      <Button onClick={() => setOpen(true)}>Record expense</Button>
      {state.status === "success" && (
        <span role="status" className="sr-only">
          {state.message}
        </span>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record an expense"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="expense-form" loading={pending}>
              Record
            </Button>
          </>
        }
      >
        <form key={state.id} id="expense-form" action={action} noValidate className="space-y-4">
          {state.formError && <Alert tone="error">{state.formError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              id="expense-category"
              name="category"
              label="What was it for?"
              required
              options={categories.map((value) => ({
                value,
                label: EXPENSE_CATEGORY_LABELS[value],
              }))}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              error={state.fieldErrors.category?.[0]}
            />
            <Input
              id="expense-amount"
              name="amount"
              label="Amount (₹)"
              inputMode="decimal"
              required
              defaultValue={typed?.amount ?? ""}
              error={state.fieldErrors.amount?.[0]}
            />
            <Input
              id="expense-date"
              name="spent_on"
              type="date"
              label="Date"
              max={today}
              required
              defaultValue={typed?.spent_on ?? today}
              error={state.fieldErrors.spent_on?.[0]}
            />
            <Select
              id="expense-mode"
              name="mode"
              label="Paid by"
              required
              options={EXPENSE_MODES.map((mode) => ({
                value: mode,
                label: PAYMENT_MODE_LABELS[mode],
              }))}
              defaultValue={typed?.mode ?? "cash"}
              error={state.fieldErrors.mode?.[0]}
            />
            {category === "salary" ? (
              <Select
                id="expense-staff"
                name="staff_record_id"
                label="Who was paid?"
                required
                placeholder={staff.length ? "Choose" : "Add a staff record in Settings first"}
                options={staff.map(({ id, name }) => ({ value: id, label: name }))}
                value={staffId}
                onChange={(event) => setStaffId(event.target.value)}
                hint={
                  attendance.length > 0
                    ? attendance.map((line) => (
                        <span key={line} className="block">
                          {line}
                        </span>
                      ))
                    : undefined
                }
                error={state.fieldErrors.staff_record_id?.[0]}
              />
            ) : (
              <Input
                id="expense-paid-to"
                name="paid_to"
                label="Paid to"
                maxLength={120}
                hint="Optional."
                defaultValue={typed?.paid_to ?? ""}
                error={state.fieldErrors.paid_to?.[0]}
              />
            )}
            <Input
              id="expense-reference"
              name="reference"
              label="Bill or reference number"
              maxLength={100}
              hint="Optional."
              defaultValue={typed?.reference ?? ""}
              error={state.fieldErrors.reference?.[0]}
            />
          </div>
          <Textarea
            id="expense-note"
            name="note"
            label="Note"
            rows={2}
            maxLength={500}
            hint="Optional."
            defaultValue={typed?.note ?? ""}
            error={state.fieldErrors.note?.[0]}
          />
        </form>
      </Modal>
    </>
  );
}

export function VoidExpenseDialog({ id, label }: { id: string; label: string }) {
  const [state, action, pending] = useActionState(voidExpense, initialFormState);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (state.status === "success") setOpen(false);
  }, [state]);
  const formId = `void-expense-${id}`;
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)} aria-label={`Void ${label}`}>
        Void
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Void ${label}?`}
        description="It stays in the list, marked void, and no longer counts."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="submit" form={formId} variant="danger" loading={pending}>
              Void
            </Button>
          </>
        }
      >
        <form key={state.id} id={formId} action={action} noValidate className="space-y-4">
          {state.formError && <Alert tone="error">{state.formError}</Alert>}
          <input type="hidden" name="id" value={id} />
          <Input
            id={`${formId}-reason`}
            name="void_reason"
            label="Reason"
            required
            maxLength={500}
            defaultValue={state.values?.void_reason ?? ""}
            error={state.fieldErrors.void_reason?.[0]}
          />
        </form>
      </Modal>
    </>
  );
}
