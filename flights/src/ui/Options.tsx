import { Link } from './router';

export interface Option { title: string; detail?: string; preferred?: boolean; to?: string; onClick?: () => void }

/** A list of choices that each move straight to the next step. */
export function Options({ items }: { items: Option[] }) {
  return (
    <ul className="options">
      {items.map((o) => {
        const inside = <span><strong>{o.title}</strong>{o.detail && <small>{o.detail}</small>}</span>;
        const look = o.preferred ? 'preferred' : '';
        return <li key={o.title}>{o.to ? <Link to={o.to} className={look}>{inside}</Link> : <button className={look} onClick={o.onClick}>{inside}</button>}</li>;
      })}
    </ul>
  );
}

export const Back = ({ to }: { to: string }) => <p className="back"><Link to={to}>Back</Link></p>;
