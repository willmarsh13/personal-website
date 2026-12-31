import { useMemo } from 'react';
import type { Shared } from '../lib/share';
import { formatAround, formatDistance, plural, unitName, type Stats } from '../lib/stats';
import { Recap } from '../render/recap';
import { Glass } from './Glass';
import { Player } from './Player';
import { Link } from './router';

/** What someone sees when they open a link they were sent. */
export function SharedScreen({ shared, stats }: { shared: Shared; stats: Stats }) {
  const { name, year, units, shape } = shared;
  const recap = useMemo(() => new Recap({ stats, year, units, shape, name }), [stats, year, units, shape, name]);
  return (
    <div className="recap">
      <Player recap={recap} shape={shape} paused={false} />
      <Glass className="panel side">
        <h1>{name ? `${name}’s ${year} flights` : `${year} in flights`}</h1>
        <p className="lead">{plural(stats.legs.length, 'flight')}, {formatDistance(stats.km, units)} {unitName(units)}, {formatAround(stats.laps)} {stats.laps < 1 && 'of the way '}around the Earth.</p>
        <div className="actions end"><Link className="button primary" to="/">Make your own</Link></div>
      </Glass>
    </div>
  );
}
