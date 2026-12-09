"""Generate paired household evacuation replays; Python 3.9+, standard library."""
import argparse
import heapq
import json
import math
import random
import statistics
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ZONES = [('1A', 570, 2256), ('1B', 225, 805), ('2', 550, 2114),
         ('3', 497, 1856), ('4', 574, 2599)]
SHELTER_X = [-76, 0, 76]
NAMES = ['Current Situation', 'Earlier Warning', 'More Vehicles',
         'Different Evacuation Decisions', 'Improved Assignment']
PREP = {'Less than 15 minutes': (3, 15), '15-30 minutes': (15, 30),
        '31-60 minutes': (31, 60), '1-2 hours': (60, 120)}
TRAVEL = {'Less than 10 minutes': (3, 10), '10-20 minutes': (10, 20),
          '21-30 minutes': (21, 30), '31-60 minutes': (31, 60)}
DELAY = {'Evacuate immediately': 0, 'Prepare belongings first, then evacuate': 0,
         'Wait for transportation': 5, 'Wait for further instructions': 15,
         'Wait and observe the water level': 25,
         'Evacuate only when water enters the house': 45}


def population(seed):
    rng = random.Random(seed)
    profiles = json.loads((ROOT / 'profiles.json').read_text(encoding='utf-8-sig'))
    def duration(row, field, bands):
        answer = row[field].replace('\u2013', '-')
        if answer not in bands:
            if not answer.startswith('Not sure'):
                raise ValueError(f'Unrecognized {field} time band: {answer}')
            known = [p[field].replace('\u2013', '-') for p in profiles]
            answer = rng.choice([value for value in known if value in bands])
        return rng.uniform(*bands[answer])
    people = []
    for z, (_, count, residents) in enumerate(ZONES):
        group = []
        for i in range(count):
            p = rng.choice(profiles)
            size = int(p['size'][0]) + rng.randrange(2)
            usual = p['mode']
            mode = ('walk' if usual == 'Walking' else 'own' if 'own' in usual
                    else 'lgu' if 'LGU' in usual else 'shared')
            if p['need'] == 'Yes' and (p['help'] == 'Yes' or 'transportation' in p['decision']):
                mode = 'lgu'
            dest = 0 if p['dest'] == 'Municipal Evacuation and Convention Center' else min(
                (1, 2), key=lambda site: abs((-64 + 32*z) - SHELTER_X[site]))
            group.append(dict(z=z, size=size, slot=rng.randrange(12), mode=mode, dest=dest,
                              prep=duration(p, 'prep', PREP), travel=duration(p, 'travel', TRAVEL),
                              delay=DELAY[p['decision']], access=rng.uniform(1, 5)))
        difference = residents - sum(h['size'] for h in group)
        while difference:
            h = rng.choice(group)
            step = 1 if difference > 0 else -1
            if 1 <= h['size'] + step <= 10:
                h['size'] += step
                difference -= step
        people.extend(group)
    return people


PEAK_DEPTH = 0.72

def flood_factor(t):
    return 1 + 0.35 * (PEAK_DEPTH / 1.8) * min(1, max(0, (t - 50) / 90))


def drive(zone, shelter, time):
    distance = 42 + abs((-64 + 32 * zone) - SHELTER_X[shelter])
    return distance / 12 * flood_factor(time)


def simulate(people, scenario, drive_fn=drive, local_factor=None):
    warning = 0 if scenario == 1 else 30
    trucks, vans = (8, 10) if scenario == 2 else (6, 8)
    events, trips = [], []
    queues = defaultdict(list)
    for i, h in enumerate(people):
        depart = warning + h['prep'] + (0 if scenario == 3 else h['delay'])
        ready = depart + h['access']
        safe = depart + h['travel'] * (local_factor(i, depart) if local_factor else flood_factor(depart))
        events.append([depart, ready if h['mode'] == 'lgu' else depart, -1, safe,
                       h['dest'], -1, h['mode']])
        if h['mode'] == 'lgu':
            queues[h['z'], h['dest']].append(i)
    for q in queues.values():
        q.sort(key=lambda i: events[i][1])
    fleet = [(warning, v, v % len(SHELTER_X)) for v in range(trucks + vans)]
    heapq.heapify(fleet)
    while queues:
        start, v, origin = heapq.heappop(fleet)
        cap = 30 if v < trucks else 14
        if scenario == 4:
            # Prefer full loads on short cycles; waiting ages into the score.
            def score(key):
                z, d = key
                first = events[queues[key][0]][1]
                arrive = start + drive_fn(z, origin, start)
                available = sum(people[i]['size'] for i in queues[key][:cap]
                                if events[i][1] <= max(first, arrive) + 2)
                cycle = max(0, first-arrive) + drive_fn(z, origin, start) + drive_fn(z, d, arrive)
                return min(cap, available) / max(1, cycle) + max(0, start-first) / 60
            key = max(queues, key=score)
        else:
            key = min(queues, key=lambda k: events[queues[k][0]][1])
        z, dest = key
        q = queues[key]
        arrive = start + drive_fn(z, origin, start)
        board = max(arrive, events[q[0]][1])
        load, boarded = 0, []
        while q and events[q[0]][1] <= board + 2 and load + people[q[0]]['size'] <= cap:
            i = q.pop(0)
            boarded.append(i)
            load += people[i]['size']
        leave = board + 2 + load * 0.08
        at_shelter = leave + drive_fn(z, dest, leave)
        end = at_shelter + 1 + load * 0.05
        trips.append([v, z, origin, dest, start, arrive, leave, at_shelter, end, load])
        for i in boarded:
            events[i][2:6] = [max(board, events[i][1]), end, dest, v]
        if not q:
            del queues[key]
        heapq.heappush(fleet, (end, v, dest))
    times = sorted(e[3] for e in events)
    def rounded(rows):
        return [[round(v, 3) if isinstance(v, float) else v for v in row] for row in rows]
    return dict(name=NAMES[scenario], warning=warning, trucks=trucks, vans=vans,
                events=rounded(events), trips=rounded(trips),
                metrics=[round(x, 2) for x in (times[math.ceil(len(times)*0.5)-1],
                         times[math.ceil(len(times)*0.9)-1], times[-1])])


def generate(seed):
    people = population(seed)
    runs = [simulate(people, n) for n in range(5)]
    return dict(seed=seed, zones=ZONES, households=[[h['z'], h['size'], h['slot']] for h in people],
                runs=runs)


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--seed', type=int, default=2026)
    cli.add_argument('--replicates', type=int, default=25, choices=range(1, 101),
                     metavar='1..100')
    args = cli.parse_args()
    result = generate(args.seed)
    clearance = [[r['metrics'][2]] for r in result['runs']]
    for seed in range(args.seed + 1, args.seed + args.replicates):
        for sample, run in zip(clearance, generate(seed)['runs']):
            sample.append(run['metrics'][2])
    result['replicates'] = args.replicates
    result['clearanceRanges'] = [[min(values), max(values)] for values in clearance]
    payload = json.dumps(result, separators=(',', ':'))
    (ROOT / 'dist' / 'simulation.json').write_text(payload)
    (ROOT / 'dist' / 'replay.js').write_text('const replayData = ' + payload + ';\n')
    for run in result['runs']:
        print(run['name'], run['metrics'])
