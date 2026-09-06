<script>
  import { getContext, onMount } from 'svelte';
  import { APP_CONTEXT } from '../app/context.js';
  import AppShell from '../components/AppShell.svelte';
  import DayScheduleDialog from '../components/DayScheduleDialog.svelte';
  import { dateKeyFromDate, formatDay, formatMonth, isDateKey, isMonthKey, monthGrid, monthKeyFromDate, shiftMonth, visibleMonthRange } from '../domain/calendar.js';
  import { buildScheduleDays } from '../services/schedule-service.js';

  export let monthKey = '';
  export let dateKey = '';
  const { repositories, router } = getContext(APP_CONTEXT);
  const todayKey = dateKeyFromDate();
  let status = 'loading';
  let error = null;
  let routines = [];
  let rangeData = { entries: [], runs: [] };
  let dayData = { entries: [], runs: [], linkedRuns: [] };

  $: activeMonth = isMonthKey(monthKey) ? monthKey : monthKeyFromDate();
  $: validDay = dateKey && isDateKey(dateKey) && dateKey.startsWith(activeMonth) ? dateKey : '';
  $: grid = monthGrid(activeMonth);
  $: days = buildScheduleDays(rangeData, routines);

  onMount(load);

  async function load() {
    status = 'loading';
    error = null;
    try {
      const range = visibleMonthRange(activeMonth);
      [routines, rangeData] = await Promise.all([repositories.routines.list(), repositories.schedule.listRange(range.firstDateKey, range.lastDateKey)]);
      dayData = validDay ? await repositories.schedule.getDay(validDay) : { entries: [], runs: [], linkedRuns: [] };
      status = 'ready';
    } catch (caught) { error = caught; status = 'error'; }
  }

  async function reloadDay() {
    const range = visibleMonthRange(activeMonth);
    [rangeData, dayData, routines] = await Promise.all([
      repositories.schedule.listRange(range.firstDateKey, range.lastDateKey),
      validDay ? repositories.schedule.getDay(validDay) : Promise.resolve({ entries: [], runs: [], linkedRuns: [] }),
      repositories.routines.list()
    ]);
  }

  function openDay(value) { router.navigate(`/schedule/${value}`); }
  function closeDay() { router.navigate(`/schedule/${activeMonth}`); }
  function goMonth(offset) { router.navigate(`/schedule/${shiftMonth(activeMonth, offset)}`); }
  function itemStyle(item) { return `--type-color: var(--routine-${item.colorKey})`; }
  function dayLabel(cell, items) {
    const scheduled = items.filter((item) => item.kind === 'scheduled').length;
    const runs = items.reduce((total, item) => total + (item.runCount ?? 0), 0);
    return `${formatDay(cell.dateKey)}, ${scheduled} scheduled routines, ${runs} completed runs`;
  }
</script>

<AppShell title="Schedule" subtitle="Planned classes and run history">
  <section class="schedule panel">
    <header class="schedule-head">
      <div><p class="eyebrow">Monthly schedule</p><h1>{formatMonth(activeMonth)}</h1></div>
      <div class="month-actions"><button aria-label="Previous month" on:click={() => goMonth(-1)}>←</button><button on:click={() => router.navigate(`/schedule/${todayKey}`)}>Today</button><button aria-label="Next month" on:click={() => goMonth(1)}>→</button></div>
    </header>
    <div class="legend" aria-label="Schedule legend"><span><i class="planned"></i> Scheduled</span><span><i class="run">✓</i> Run</span><span>Routine type is shown by the colored edge and name.</span></div>

    {#if status === 'error'}
      <div class="state"><h2>Unable to load the schedule</h2><p>{error.message}</p><button on:click={load}>Try again</button></div>
    {:else}
      <div class="calendar-scroll" aria-busy={status === 'loading'}>
        <table class="calendar">
          <thead><tr>{#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as weekday}<th scope="col">{weekday}</th>{/each}</tr></thead>
          <tbody>
            {#each Array.from({ length: 6 }) as _, week}
              <tr>
                {#each grid.slice(week * 7, week * 7 + 7) as cell (cell.dateKey)}
                  {@const items = days.get(cell.dateKey) ?? []}
                  <td class:outside={!cell.inMonth} class:today={cell.dateKey === todayKey}>
                    <button class="day" on:click={() => openDay(cell.dateKey)} aria-label={dayLabel(cell, items)}>
                      <span class="day-number">{cell.date.getDate()}{#if cell.dateKey === todayKey}<small>Today</small>{/if}</span>
                      <span class="day-items">
                        {#each items.slice(0, 3) as item (item.id)}
                          <span class:completed={item.kind === 'run' || item.runCount} class="routine-pill" style={itemStyle(item)}><i>{item.kind === 'run' || item.runCount ? '✓' : ''}</i><b>{item.name}</b>{#if item.runCount > 1}<em>×{item.runCount}</em>{/if}</span>
                        {/each}
                        {#if items.length > 3}<span class="more">+{items.length - 3} more</span>{/if}
                      </span>
                    </button>
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
        {#if status === 'loading'}<div class="loading">Loading schedule…</div>{/if}
      </div>
    {/if}
  </section>
</AppShell>

<DayScheduleDialog open={Boolean(validDay)} dateKey={validDay} {routines} data={dayData} onClose={closeDay} onChanged={reloadDay} />

<style>
  .schedule { height: 100%; min-height: 0; display: grid; grid-template-rows: auto auto minmax(0, 1fr); overflow: hidden; }
  .schedule-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; border-bottom: 1px solid var(--line); padding: 1rem 1.2rem; }
  h1, h2, p { margin-bottom: 0; }
  .month-actions { display: flex; gap: .5rem; }
  .month-actions button:first-child, .month-actions button:last-child { width: 46px; padding: 0; }
  .legend { display: flex; align-items: center; flex-wrap: wrap; gap: 1rem; border-bottom: 1px solid var(--line); padding: .55rem 1.2rem; color: var(--muted); font-size: .75rem; }
  .legend span { display: flex; align-items: center; gap: .35rem; }
  .legend i { width: 15px; height: 15px; display: inline-grid; place-items: center; border: 1px dashed var(--muted); border-radius: 4px; font-size: .68rem; font-style: normal; }
  .legend i.run { border-style: solid; color: var(--accent); }
  .calendar-scroll { min-height: 0; position: relative; overflow: auto; }
  .calendar { width: 100%; height: 100%; min-width: 660px; table-layout: fixed; border-collapse: collapse; }
  th { height: 30px; border-bottom: 1px solid var(--line); color: var(--muted); font-size: .7rem; letter-spacing: .08em; text-transform: uppercase; }
  td { height: calc((100% - 30px) / 6); border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); vertical-align: top; }
  td:last-child { border-right: 0; }
  .day { width: 100%; height: 100%; min-height: 72px; display: grid; align-content: start; gap: .3rem; overflow: hidden; border: 0; border-radius: 0; background: transparent; padding: .35rem; text-align: left; }
  .day:hover { background: color-mix(in srgb, var(--selected) 70%, transparent); }
  .outside .day { opacity: .45; }
  .today .day { box-shadow: inset 0 0 0 2px var(--accent); }
  .day-number { display: flex; align-items: center; justify-content: space-between; font-size: .72rem; font-weight: 900; }
  .day-number small { color: var(--accent); font-size: .56rem; text-transform: uppercase; }
  .day-items { min-width: 0; display: grid; gap: .2rem; }
  .routine-pill { min-width: 0; display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; align-items: center; gap: .22rem; border: 1px dashed var(--line); border-left: 3px solid var(--type-color); border-radius: 6px; background: var(--raised); padding: .2rem .28rem; font-size: .62rem; font-style: normal; }
  .routine-pill.completed { border-style: solid; }
  .routine-pill i { color: var(--accent); font-style: normal; }
  .routine-pill b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .routine-pill em { color: var(--muted); font-style: normal; }
  .more { color: var(--muted); font-size: .6rem; font-weight: 700; }
  .loading { position: absolute; inset: 30px 0 0; display: grid; place-items: center; background: color-mix(in srgb, var(--panel) 75%, transparent); color: var(--muted); }
  .state { min-height: 20rem; display: grid; place-content: center; justify-items: center; gap: .7rem; padding: 2rem; color: var(--muted); text-align: center; }
  @media (max-width: 700px), (orientation: portrait) {
    .schedule { height: calc(100dvh - 150px); min-height: 36rem; }
    .schedule-head { align-items: flex-start; padding: .75rem; }
    .schedule-head h1 { font-size: 1.5rem; }
    .legend { padding: .45rem .75rem; }
    .legend span:last-child { display: none; }
    .day { padding: .25rem; }
    .routine-pill { grid-template-columns: 8px minmax(0, 1fr); }
    .routine-pill em { display: none; }
  }
</style>
