# Cut taglines, helper text and secondary labels

Show what the user needs and nothing that explains the screen. If a screen needs helper text to make sense, fix the layout: grouping, order, a clearer control or a better primary label.

## Incorrect

```tsx
export function BillingPage({ invoices }: { invoices: Invoice[] }) {
  return (
    <section>
      <h1>Billing</h1>
      <p className="subtitle">
        Manage your invoices and payments in one place.
      </p>
      <label>
        Email
        <input type="email" name="billingEmail" />
        <small>
          Enter the email address where you want to receive invoices.
        </small>
      </label>
      <InvoiceTable invoices={invoices} />
      <span className="muted">Showing all invoices</span>
    </section>
  );
}
```

## Correct

```tsx
export function BillingPage({ invoices }: { invoices: Invoice[] }) {
  return (
    <section>
      <h1>Billing</h1>
      <label>
        Invoice email
        <input type="email" name="billingEmail" />
      </label>
      <InvoiceTable invoices={invoices} />
    </section>
  );
}
```

The helper text is folded into a better label, and the subtitle and footer, which restate the screen, are gone.

## Looks like a break but is not

```tsx
<label>
  Monthly budget
  <input type="number" name="budget" aria-describedby="budget-unit" />
  <span id="budget-unit">JOD</span>
</label>;
{
  error && <p role="alert">{error}</p>;
}
```

A unit, an error message, a legal notice and an accessible label carry information the control cannot work without. They stay.
