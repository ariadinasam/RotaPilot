import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ClerkProvider, SignIn, SignUp, Show, useClerk, useUser } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';
import L, { type LatLngTuple } from 'leaflet';
import { CircleMarker, MapContainer, Marker, Popup, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, Bike, Box, CalendarDays, Check,
  CheckCircle2, ChevronDown, CircleDollarSign, Clock3, Compass, Download, FileUp,
  Gauge, LocateFixed, LogOut, MapPin, Menu, Navigation, PackageCheck, Plus, Search,
  Settings2, TrendingUp, Truck, Wallet, X, Trash2, Pencil, Play, Route as RouteIcon,
  CircleAlert, ExternalLink, Upload, RotateCw
} from 'lucide-react';
import { Link, Redirect, Route, Router as WouterRouter, Switch, useLocation } from 'wouter';
import { toast, Toaster } from 'sonner';
import {
  useGetProfile, useListPackages, useListRoutes, useListTransactions, useGetReportSummary,
  useCreatePackage, useUpdatePackage, useDeletePackage, useImportPackages, useOptimizeRoute,
  useStartRoute, useUpdateRouteStop, useCompleteRoute, useCreateTransaction, useDeleteTransaction,
  useSaveProfile, useSeedDemoData, getGetProfileQueryKey, getListPackagesQueryKey, getListRoutesQueryKey,
  getListTransactionsQueryKey, getGetReportSummaryQueryKey, type Package as Parcel,
  type PackageInput, type DriverProfileInput, type TransactionInput
} from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/pages/not-found';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 20_000 } } });
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const clerkPubKey = publishableKeyFromHost(window.location.hostname, import.meta.env.VITE_CLERK_PUBLISHABLE_KEY);
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
function stripBase(path: string) { return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || '/' : path; }
const money = (v?: number | null) => (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v?: number | null, digits = 1) => (v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: digits });
const shortDate = (s?: string | null) => {
  if (!s) return '—';
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(s);
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
};
const localDateInput = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const defaultMapCenter: LatLngTuple = [-3.73, -38.49];
const mapUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const mapAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

function numberMarkerIcon(number: string, origin = false) {
  return L.divIcon({
    className: '',
    html: `<span class="rp-map-marker ${origin ? 'rp-map-origin' : ''}">${number}</span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

function MapViewport({ points }: { points: LatLngTuple[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0], 14);
    else if (points.length > 1) map.fitBounds(points, { padding: [32, 32], maxZoom: 15 });
  }, [map, points]);
  return null;
}

function CoordinateClick({ onPick }: { onPick: (point: LatLngTuple) => void }) {
  useMapEvents({
    click(event) {
      onPick([event.latlng.lat, event.latlng.lng]);
    },
  });
  return null;
}

function MapPointPicker({
  latitude,
  longitude,
  onPick,
  height = 'h-[220px]',
}: {
  latitude: number | null;
  longitude: number | null;
  onPick: (point: LatLngTuple) => void;
  height?: string;
}) {
  const center: LatLngTuple =
    latitude != null && longitude != null
      ? [latitude, longitude]
      : defaultMapCenter;
  const points = useMemo<LatLngTuple[]>(
    () => latitude != null && longitude != null ? [[latitude, longitude]] : [],
    [latitude, longitude],
  );
  return <div className={`overflow-hidden rounded-xl border border-[#ded9ca] ${height}`}>
    <MapContainer center={center} zoom={latitude != null ? 15 : 12} scrollWheelZoom={false} className="h-full w-full">
      <TileLayer attribution={mapAttribution} url={mapUrl} />
      <MapViewport points={points} />
      <CoordinateClick onPick={onPick} />
      {latitude != null && longitude != null && <CircleMarker center={[latitude, longitude]} radius={9} pathOptions={{ color: '#203b38', fillColor: '#f0c95b', fillOpacity: 1, weight: 3 }}><Tooltip permanent direction="top">Ponto selecionado</Tooltip></CircleMarker>}
    </MapContainer>
  </div>;
}

const routes = [
  { href: '/dashboard', label: 'Visão geral', icon: Activity },
  { href: '/packages', label: 'Encomendas', icon: Box },
  { href: '/plan', label: 'Planejar rota', icon: Compass },
  { href: '/execute', label: 'Em execução', icon: Navigation },
  { href: '/finance', label: 'Financeiro', icon: Wallet },
  { href: '/reports', label: 'Relatórios', icon: TrendingUp },
  { href: '/profile', label: 'Meu perfil', icon: Settings2 },
];
const cls = (...s: Array<string | false | null | undefined>) => s.filter(Boolean).join(' ');
const btn = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[.98] disabled:opacity-50 disabled:cursor-not-allowed';
const input = 'w-full rounded-xl border border-[#d9d3c3] bg-[#fffdf7] px-3.5 py-3 text-sm text-[#203b38] outline-none transition placeholder:text-[#90948a] focus:border-[#738e78] focus:ring-2 focus:ring-[#d9e2d4]';

function CacheInvalidator() {
  const { addListener } = useClerk();
  const client = useQueryClient();
  const prev = useRef<string | null | undefined>(undefined);
  useEffect(() => addListener(({ user }) => {
    const id = user?.id ?? null;
    if (prev.current !== undefined && prev.current !== id) client.clear();
    prev.current = id;
  }), [addListener, client]);
  return null;
}

function Brand({ inverse = false }: { inverse?: boolean }) {
  return <Link href="/" className="inline-flex items-center gap-2.5" data-testid="link-brand">
    <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-[#f0c95b] text-[#203b38]"><Navigation size={21} strokeWidth={2.7} /></span>
    <span className={cls('font-[800] tracking-[-.055em] text-[21px]', inverse ? 'text-[#f5f0df]' : 'text-[#203b38]')}>RotaPilot</span>
  </Link>;
}

function Landing() {
  const { user } = useUser();
  return <main className="min-h-[100dvh] bg-[#f2efe5] text-[#203b38]">
    <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 lg:px-10">
      <Brand />
      <div className="flex items-center gap-2">
        {user ? <Link href="/dashboard" className={`${btn} bg-[#203b38] text-[#f8f4e9]`} data-testid="link-open-dashboard">Abrir painel <ArrowRight size={16}/></Link> :
          <><Link href="/sign-in" className="px-4 py-2.5 text-sm font-semibold" data-testid="link-sign-in">Entrar</Link><Link href="/sign-up" className={`${btn} bg-[#203b38] text-[#f8f4e9]`} data-testid="link-sign-up">Começar <ArrowRight size={16}/></Link></>}
      </div>
    </header>
    <section className="rp-grid relative overflow-hidden px-5 pb-20 pt-12 lg:px-10 lg:pb-28 lg:pt-20">
      <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1.04fr_.96fr]">
        <div className="rp-enter">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#d7d2c3] bg-[#faf8f1] px-3 py-1.5 text-xs font-semibold uppercase tracking-[.14em] text-[#61776b]"><span className="h-2 w-2 rounded-full bg-[#d8b848]"/> Feito para quem vive na rua</div>
          <h1 className="rp-display max-w-3xl text-[clamp(3.6rem,8vw,6.7rem)] leading-[.96]">Uma rota melhor.<br/><span className="text-[#66806e]">Um turno mais claro.</span></h1>
          <p className="mt-7 max-w-xl text-lg leading-8 text-[#65736a]">Organize suas encomendas, acompanhe cada entrega e descubra o que realmente sobrou no fim do dia.</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/sign-up" className={`${btn} bg-[#f0c95b] px-5 py-3.5 text-[#203b38] shadow-[0_6px_0_#d1ad47]`} data-testid="link-start-free">Organizar meu próximo turno <ArrowRight size={17}/></Link>
            <Link href="/sign-in" className={`${btn} border border-[#d7d2c3] bg-[#faf8f1] px-5 py-3.5`} data-testid="link-returning">Já tenho uma conta</Link>
          </div>
          <div className="mt-12 flex items-center gap-5 text-xs font-medium text-[#738078]"><span className="flex items-center gap-2"><Check size={15}/> Seus dados, só seus</span><span className="flex items-center gap-2"><Check size={15}/> Sem distância inventada</span></div>
        </div>
        <div className="relative mx-auto w-full max-w-[550px] rp-enter" style={{ animationDelay: '100ms' }}>
          <div className="absolute -right-4 -top-5 h-40 w-40 rounded-full bg-[#e8d991] opacity-40 blur-3xl"/>
          <div className="relative overflow-hidden rounded-[28px] border border-[#d9d3c3] bg-[#faf8f1] p-4 shadow-[0_28px_70px_rgba(32,59,56,.12)] sm:p-6">
            <div className="flex items-center justify-between border-b border-[#e6e1d5] pb-4"><div><div className="text-[11px] font-bold uppercase tracking-[.16em] text-[#869087]">Seu turno, em foco</div><div className="mt-1 font-bold">Quarta-feira, 18 de junho</div></div><div className="rounded-xl bg-[#e8eee4] px-3 py-2 text-xs font-semibold text-[#426451]">4 paradas</div></div>
            <div className="relative mt-5 space-y-3 pl-7 before:absolute before:bottom-5 before:left-[11px] before:top-3 before:border-l-2 before:border-dashed before:border-[#c4d0c2]">
              {[['01','Rua Harmonia, 448','Vila Madalena','Entregue'],['02','Av. Rebouças, 1280','Pinheiros','Próxima parada'],['03','Rua dos Pinheiros, 91','Pinheiros','Pendente']].map(([n,a,d,s],i)=><div key={n} className="relative flex items-center gap-3 rounded-2xl border border-[#e8e3d8] bg-[#fffdf8] p-3.5"><div className={cls('absolute -left-7 grid h-6 w-6 place-items-center rounded-full border-2 text-[9px] font-bold',i===0?'border-[#6f9278] bg-[#e5eee4] text-[#426451]':'border-[#d7d3c7] bg-[#faf8f1] text-[#7d887e')}>{i===0?<Check size={12}/>:n}</div><div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{a}</div><div className="mt-0.5 text-xs text-[#899187]">{d}</div></div><span className={cls('whitespace-nowrap rounded-lg px-2 py-1 text-[10px] font-bold',i===1?'bg-[#f3e6b5] text-[#78601c]':'bg-[#e9eee6] text-[#607568]')}>{s}</span></div>)}
            </div>
            <div className="mt-5 flex items-center justify-between rounded-2xl bg-[#203b38] p-4 text-[#f6f2e5]"><div><div className="text-[10px] uppercase tracking-[.13em] text-[#b9c7b9]">Distância planejada</div><div className="mt-1 rp-mono text-xl">12,8 km</div></div><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#f0c95b] text-[#203b38]"><RouteIcon size={20}/></div></div>
            <div className="mt-3 text-center text-[10px] text-[#92968d]">Visual demonstrativo · dados fictícios</div>
          </div>
        </div>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-5 py-20 lg:px-10">
      <div className="mb-12 max-w-2xl"><p className="text-xs font-bold uppercase tracking-[.16em] text-[#718779]">Da lista ao resultado</p><h2 className="rp-display mt-4 text-4xl leading-tight sm:text-5xl">Cada parte do turno, no lugar certo.</h2></div>
      <div className="grid gap-4 md:grid-cols-3">
        {[{n:'01',title:'Organize a carga',body:'Traga sua lista por CSV ou cadastre encomendas em poucos toques.',icon:Box},{n:'02',title:'Planeje com o que existe',body:'Ordene paradas pela distância geográfica entre coordenadas informadas.',icon:Compass},{n:'03',title:'Feche a conta',body:'Registre entregas, falhas, ganhos e custos reais do seu turno.',icon:CircleDollarSign}].map(x=><article key={x.n} className="rp-card p-6 sm:p-7"><div className="flex items-start justify-between"><span className="rp-mono text-xs text-[#89948a]">{x.n} / 03</span><x.icon size={23} className="text-[#637f6b]"/></div><h3 className="mt-8 text-xl font-bold">{x.title}</h3><p className="mt-3 leading-6 text-[#737c73]">{x.body}</p></article>)}
      </div>
    </section>
    <footer className="border-t border-[#ddd8cb] px-5 py-7 text-center text-xs text-[#7c877d]">RotaPilot · Um apoio prático para cada turno.</footer>
  </main>;
}

function Protected({ children }: { children: ReactNode }) {
  return <><Show when="signed-in">{children}</Show><Show when="signed-out"><Redirect to="/" /></Show></>;
}

function Shell({ children, title, eyebrow }: { children: ReactNode; title: string; eyebrow: string }) {
  const [path] = useLocation();
  const [mobile, setMobile] = useState(false);
  const { signOut } = useClerk();
  const { user } = useUser();
  return <div className="rp-shell min-h-[100dvh]">
    <aside className="rp-sidebar fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col px-4 py-5 text-[#f5f0df] lg:flex">
      <div className="px-2"><Brand inverse/></div>
      <div className="mt-10 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-[#a9b8a9]">Seu espaço</div>
      <nav className="mt-3 flex-1 space-y-1">{routes.map(r=>{const Icon=r.icon;return <Link key={r.href} href={r.href} className={cls('flex items-center gap-3 rounded-xl px-3 py-3 text-[13px] font-medium transition',path===r.href?'bg-[#f0c95b] text-[#203b38]':'text-[#c7d0c3] hover:bg-[#2b4944] hover:text-white')} data-testid={`nav-${r.href.slice(1)}`}><Icon size={17}/>{r.label}{r.href==='/execute'&&<span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#e2c151]"/>}</Link>})}</nav>
      <div className="rounded-2xl border border-[#48645b] bg-[#294640] p-4"><div className="text-[10px] font-bold uppercase tracking-[.15em] text-[#c4cfbd]">Rota do dia</div><p className="mt-2 text-sm font-semibold">Pronto para sair?</p><Link href="/plan" className="mt-3 flex items-center justify-between rounded-xl bg-[#f0c95b] px-3 py-2.5 text-xs font-bold text-[#203b38]" data-testid="link-sidebar-plan">Planejar agora <ArrowRight size={15}/></Link></div>
      <button onClick={()=>signOut({redirectUrl:basePath||'/'})} className="mt-4 flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#c7d0c3] hover:bg-[#2b4944]" data-testid="button-sign-out"><LogOut size={17}/> Sair da conta</button>
    </aside>
    <div className="lg:pl-[248px]">
      <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-[#ded9ca] bg-[#f2efe5]/95 px-4 backdrop-blur sm:px-7">
        <button className="grid h-10 w-10 place-items-center rounded-xl border border-[#ddd8ca] bg-[#faf8f1] lg:hidden" onClick={()=>setMobile(!mobile)} aria-label="Abrir menu"><Menu size={19}/></button>
        <div className="hidden sm:block"><div className="text-[10px] font-bold uppercase tracking-[.16em] text-[#7d8a7e]">{eyebrow}</div><div className="mt-0.5 text-sm font-semibold text-[#29433e]">{title}</div></div>
        <div className="flex items-center gap-3"><div className="hidden text-right sm:block"><div className="text-xs font-bold">{user?.fullName || user?.firstName || 'Entregador'}</div><div className="text-[10px] text-[#829087]">Operação independente</div></div><div className="grid h-9 w-9 place-items-center rounded-full bg-[#dce5d8] text-xs font-bold text-[#365c4a]">{(user?.firstName||'RP').slice(0,1).toUpperCase()}</div></div>
      </header>
      {mobile&&<div className="fixed inset-0 z-50 bg-[#10231f]/35 lg:hidden" onClick={()=>setMobile(false)}><div className="rp-sidebar h-full w-[280px] p-5 text-white" onClick={e=>e.stopPropagation()}><div className="flex items-center justify-between"><Brand inverse/><button onClick={()=>setMobile(false)}><X/></button></div><nav className="mt-8 space-y-1">{routes.map(r=>{const Icon=r.icon;return <Link key={r.href} href={r.href} onClick={()=>setMobile(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-[#d2d9cd]"><Icon size={18}/>{r.label}</Link>})}</nav><button onClick={()=>signOut({redirectUrl:basePath||'/'})} className="mt-7 flex gap-2 px-3 py-3"><LogOut size={17}/> Sair</button></div></div>}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-7 sm:py-8">{children}</main>
    </div>
  </div>;
}

function PageHeading({ title, sub, action }: { title: string; sub: string; action?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#7c8a7e]">ROTA / PILOTO</p><h1 className="rp-display mt-1 text-3xl font-extrabold sm:text-[38px]">{title}</h1><p className="mt-2 max-w-2xl text-sm text-[#7a847b]">{sub}</p></div>{action}</div>;
}
function Skeleton({ rows = 3 }: { rows?: number }) { return <div className="space-y-3">{Array.from({length:rows},(_,i)=><div key={i} className="h-[68px] animate-pulse rounded-2xl bg-[#e7e3d8]"/>)}</div>; }
function LoadError({ retry }: { retry: () => void }) { return <div className="rp-card flex flex-col items-center p-10 text-center"><CircleAlert className="text-[#b2604f]"/><p className="mt-3 font-bold">Não foi possível carregar seus dados</p><p className="mt-1 text-sm text-[#81877d]">Confira a conexão e tente novamente.</p><button onClick={retry} className={`${btn} mt-4 bg-[#203b38] text-white`}><RotateCw size={15}/> Tentar de novo</button></div>; }
function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) { return <div className="rp-card flex flex-col items-center px-6 py-12 text-center"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#e9eee5] text-[#617f6b]"><Box size={22}/></span><h3 className="mt-4 font-bold">{title}</h3><p className="mt-1 max-w-sm text-sm text-[#80877c]">{body}</p>{action&&<div className="mt-5">{action}</div>}</div>; }
function Stat({ label, value, note, icon: Icon, tone = 'green' }: { label: string; value: string; note: string; icon: typeof Activity; tone?: string }) {
  return <div className="rp-card p-4 sm:p-5"><div className="flex items-start justify-between"><div className="text-xs font-semibold text-[#7d867b]">{label}</div><span className={cls('grid h-9 w-9 place-items-center rounded-xl',tone==='yellow'?'bg-[#f5ecc9] text-[#8d7426]':tone==='red'?'bg-[#f2e1dc] text-[#a95b4b]':'bg-[#e5ece2] text-[#55745e]')}><Icon size={17}/></span></div><div className="rp-display mt-4 text-2xl font-extrabold sm:text-3xl">{value}</div><div className="mt-1 text-[11px] text-[#8b9187]">{note}</div></div>;
}

function Dashboard() {
  const p=useListPackages(); const r=useListRoutes(); const t=useListTransactions(); const profile=useGetProfile(); const client=useQueryClient(); const seedDemo=useSeedDemoData();
  const today=localDateInput(new Date());
  const dayRange=useMemo(()=>({from:today,to:today}),[today]);
  const daily=useGetReportSummary(dayRange);
  const packages=p.data||[], tx=t.data||[], routeList=r.data||[];
  const pending=packages.filter(x=>x.status==='pending').length;
  const completed=routeList.filter(x=>x.status==='completed');
  const delivered=daily.data?.packagesDelivered||0;
  const income=daily.data?.grossIncome||0;
  const expenses=daily.data?.expenses||0;
  const active=routeList.find(x=>x.status==='in_progress');
  const hasDemo=packages.some(x=>x.isDemo)||tx.some(x=>x.isDemo);
  const loadDemo=()=>seedDemo.mutate(undefined,{onSuccess:result=>{void client.invalidateQueries({queryKey:getListPackagesQueryKey()});void client.invalidateQueries({queryKey:getListTransactionsQueryKey()});void client.invalidateQueries({queryKey:getGetReportSummaryQueryKey(),exact:false});toast.success(result.alreadySeeded?'Os dados DEMO já estão carregados':'Dados DEMO carregados: 5 encomendas e 3 lançamentos fictícios')},onError:()=>toast.error('Não foi possível carregar os dados de demonstração')});
  return <Shell title="Seu turno, em perspectiva" eyebrow="Painel de operação"><PageHeading title={`Bom turno${profile.data?.name?`, ${profile.data.name.split(' ')[0]}`:''}.`} sub="O que está acontecendo com suas encomendas e com o valor do seu trabalho." action={<div className="flex flex-wrap gap-2">{!hasDemo&&<button onClick={loadDemo} disabled={seedDemo.isPending} className={`${btn} border border-[#d9d3c3] bg-[#faf8f1]`} data-testid="button-load-demo"><Play size={15}/>{seedDemo.isPending?'Carregando…':'Carregar demonstração'}</button>}<Link href="/plan" className={`${btn} bg-[#203b38] text-[#f7f2e5]`} data-testid="button-plan-route"><Compass size={16}/> Planejar uma rota</Link></div>}/>
    {(p.isLoading||r.isLoading||t.isLoading||daily.isLoading)?<Skeleton rows={4}/>:p.isError||r.isError||t.isError||daily.isError?<LoadError retry={()=>{void p.refetch();void r.refetch();void t.refetch();void daily.refetch()}}/>:<>
      {hasDemo&&<div className="mb-4 rounded-xl border border-[#e6dcae] bg-[#f5edce] px-4 py-3 text-xs leading-5 text-[#75652f]" data-testid="banner-demo-data"><strong>Dados DEMO incluídos.</strong> Valores e encomendas fictícios aparecem nos totais; confira os selos DEMO antes de compartilhar resultados.</div>}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Pendentes" value={String(pending)} note="Encomendas aguardando rota" icon={Box} tone="yellow"/>
        <Stat label="Entregues hoje" value={String(delivered)} note="Paradas concluídas hoje" icon={PackageCheck}/>
        <Stat label="Ganhos de hoje" value={money(income)} note="Lançamentos do dia" icon={ArrowDownLeft}/>
        <Stat label="Despesas de hoje" value={money(expenses)} note="Lançamentos do dia" icon={ArrowUpRight} tone="red"/>
      </section>
      <section className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_.85fr]">
        <div className="rp-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#e6e1d5] px-5 py-4"><div><h2 className="font-bold">Sua operação</h2><p className="mt-1 text-xs text-[#858c82]">Um retrato baseado nos registros salvos</p></div><span className="rounded-lg bg-[#e8eee4] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide text-[#56705c]">Atualizado agora</span></div>
          <div className="grid gap-0 sm:grid-cols-3">{[{l:'Rotas concluídas',v:String(completed.length),s:'rotas registradas'},{l:'Distância real',v:`${num(completed.reduce((a,x)=>a+(x.actualDistanceKm||0),0))} km`,s:'sem estimativas'},{l:'Resultado de hoje',v:money(income-expenses),s:'ganhos menos despesas'}].map((x,i)=><div key={x.l} className={cls('px-5 py-5',i!==2&&'border-b border-[#e8e3d8] sm:border-b-0 sm:border-r')}><div className="text-xs font-medium text-[#858c82]">{x.l}</div><div className="rp-display mt-3 text-2xl font-bold">{x.v}</div><div className="mt-1 text-[11px] text-[#969b91]">{x.s}</div></div>)}</div>
        </div>
        <div className="rp-card p-5"><div className="flex items-center justify-between"><h2 className="font-bold">Próximo passo</h2><Clock3 size={18} className="text-[#76877a]"/></div>{active?<><p className="mt-4 text-sm text-[#768078]">Você tem uma rota em andamento com {active.stops.length} paradas.</p><Link href="/execute" className={`${btn} mt-4 w-full bg-[#f0c95b] text-[#203b38]`} data-testid="link-resume-route">Retomar entregas <ArrowRight size={15}/></Link></>:pending>0?<><p className="mt-4 text-sm leading-6 text-[#768078]">Há {pending} encomendas pendentes. Escolha as que entram na próxima rota e confira as coordenadas.</p><Link href="/plan" className={`${btn} mt-4 w-full bg-[#203b38] text-white`} data-testid="link-plan-next">Montar rota <ArrowRight size={15}/></Link></>:<><p className="mt-4 text-sm leading-6 text-[#768078]">Sua lista está em dia. Registre ganhos e despesas para entender o resultado do turno.</p><Link href="/finance" className={`${btn} mt-4 w-full bg-[#203b38] text-white`} data-testid="link-finance-next">Abrir financeiro <ArrowRight size={15}/></Link></>}</div>
      </section>
      <section className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="rp-card p-5"><div className="flex items-center justify-between"><div><h2 className="font-bold">Encomendas recentes</h2><p className="mt-1 text-xs text-[#858c82]">Da sua lista de trabalho</p></div><Link href="/packages" className="text-xs font-bold text-[#54745e]" data-testid="link-all-packages">Ver lista <ArrowRight size={14} className="inline"/></Link></div>
          {packages.length?<div className="mt-4 divide-y divide-[#e9e4d9]">{packages.slice(0,4).map(x=><PackageRow key={x.id} item={x}/>)}</div>:<div className="mt-4"><Empty title="Sua lista começa aqui" body="Adicione as encomendas do seu próximo turno." action={<Link href="/packages" className={`${btn} bg-[#203b38] text-white`}>Adicionar encomendas</Link>}/></div>}
        </div>
        <div className="rp-card p-5"><div className="flex items-center justify-between"><div><h2 className="font-bold">Últimos movimentos</h2><p className="mt-1 text-xs text-[#858c82]">Entradas e saídas lançadas por você</p></div><Link href="/finance" className="text-xs font-bold text-[#54745e]" data-testid="link-all-transactions">Ver tudo <ArrowRight size={14} className="inline"/></Link></div>
          {tx.length?<div className="mt-4 space-y-2">{tx.slice(0,4).map(x=><div key={x.id} className="flex items-center gap-3 rounded-xl bg-[#f3f0e7] p-3"><span className={cls('grid h-8 w-8 place-items-center rounded-lg',x.type==='income'?'bg-[#e1ebde] text-[#54745e]':'bg-[#f2e3dc] text-[#a45a4b]')}>{x.type==='income'?<ArrowDownLeft size={16}/>:<ArrowUpRight size={16}/>}</span><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{x.description||x.category}</div><div className="text-[10px] text-[#8c9288]">{shortDate(x.transactionDate)}</div></div><div className={cls('rp-mono text-xs font-bold',x.type==='income'?'text-[#55745e]':'text-[#a45a4b]')}>{x.type==='income'?'+':'−'}{money(x.amount)}</div></div>)}</div>:<div className="mt-4"><Empty title="Nenhum lançamento ainda" body="Registre o que entrou e o que saiu durante o turno."/></div>}
        </div>
      </section>
    </>}
  </Shell>;
}

function PackageRow({ item, onEdit, onDelete }: { item: Parcel; onEdit?: (p:Parcel)=>void; onDelete?: (p:Parcel)=>void }) {
  const state: Record<string,string>={pending:'Pendente',in_route:'Em rota',delivered:'Entregue',failed:'Falhou',cancelled:'Cancelada'};
  return <div className="flex items-center gap-3 py-3" data-testid={`row-package-${item.id}`}><div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#e8eee4] text-[#5f7c67]"><Box size={17}/></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-bold">{item.recipient||item.trackingCode||`Encomenda ${item.id}`}</span>{item.isDemo&&<span className="rounded bg-[#f3e8bf] px-1.5 py-0.5 text-[9px] font-bold text-[#806a27]">DEMO</span>}</div><div className="mt-0.5 truncate text-xs text-[#899087]">{item.address}, {item.district?`${item.district}, `:''}{item.city}</div></div><div className="hidden text-right sm:block"><div className="rounded-lg bg-[#e9eee6] px-2 py-1 text-[10px] font-bold text-[#62766a]">{state[item.status]||item.status}</div><div className="mt-1 text-[10px] text-[#a0a49b]">{item.trackingCode||'Sem código'}</div></div>{(onEdit||onDelete)&&<div className="flex gap-1"><button onClick={()=>onEdit?.(item)} className="rounded-lg p-2 text-[#657b6b] hover:bg-[#e9eee6]" aria-label="Editar encomenda" data-testid={`button-edit-package-${item.id}`}><Pencil size={15}/></button><button onClick={()=>onDelete?.(item)} className="rounded-lg p-2 text-[#a45a4b] hover:bg-[#f2e3dc]" aria-label="Excluir encomenda" data-testid={`button-delete-package-${item.id}`}><Trash2 size={15}/></button></div>}</div>;
}

function Modal({ title, onClose, children }: { title: string; onClose:()=>void; children:ReactNode }) {
  return <div className="fixed inset-0 z-[60] flex items-end justify-center bg-[#152d28]/45 p-0 sm:items-center sm:p-4" onMouseDown={onClose}><div className="max-h-[92dvh] w-full max-w-xl overflow-auto rounded-t-[24px] bg-[#f9f7ef] p-5 shadow-2xl sm:rounded-[24px] sm:p-7" onMouseDown={e=>e.stopPropagation()}><div className="mb-5 flex items-center justify-between"><h2 className="rp-display text-2xl font-bold">{title}</h2><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-xl bg-[#eae7dd]" aria-label="Fechar"><X size={18}/></button></div>{children}</div></div>;
}

function PackageForm({ initial, onSubmit, busy }: { initial?:Parcel|null; onSubmit:(data:PackageInput)=>void; busy:boolean }) {
  const [form,setForm]=useState({trackingCode:initial?.trackingCode||'',recipient:initial?.recipient||'',address:initial?.address||'',district:initial?.district||'',city:initial?.city||'',carrier:initial?.carrier||'',latitude:initial?.latitude?.toString()||'',longitude:initial?.longitude?.toString()||''});
  const change=(key:string,value:string)=>setForm(v=>({...v,[key]:value}));
  const submit=(e:FormEvent)=>{e.preventDefault();onSubmit({trackingCode:form.trackingCode||null,recipient:form.recipient||null,address:form.address, district:form.district||null,city:form.city,carrier:form.carrier||null,latitude:form.latitude===''?null:Number(form.latitude),longitude:form.longitude===''?null:Number(form.longitude)});};
  const latitude = form.latitude && Number.isFinite(Number(form.latitude)) ? Number(form.latitude) : null;
  const longitude = form.longitude && Number.isFinite(Number(form.longitude)) ? Number(form.longitude) : null;
  return <form onSubmit={submit} className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold text-[#66766a]">Destinatário (opcional)<input className={`${input} mt-1.5`} value={form.recipient} onChange={e=>change('recipient',e.target.value)} placeholder="Nome de quem recebe" data-testid="input-package-recipient"/></label>
      <label className="text-xs font-semibold text-[#66766a]">Código de rastreio<input className={`${input} mt-1.5`} value={form.trackingCode} onChange={e=>change('trackingCode',e.target.value)} placeholder="Opcional" data-testid="input-package-tracking"/></label>
    </div>
    <label className="block text-xs font-semibold text-[#66766a]">Endereço<input required minLength={3} className={`${input} mt-1.5`} value={form.address} onChange={e=>change('address',e.target.value)} placeholder="Rua, número e complemento" data-testid="input-package-address"/></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold text-[#66766a]">Bairro<input className={`${input} mt-1.5`} value={form.district} onChange={e=>change('district',e.target.value)} placeholder="Bairro" data-testid="input-package-district"/></label>
      <label className="text-xs font-semibold text-[#66766a]">Cidade<input required minLength={2} className={`${input} mt-1.5`} value={form.city} onChange={e=>change('city',e.target.value)} placeholder="Cidade" data-testid="input-package-city"/></label>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs font-semibold text-[#66766a]">Latitude<input type="number" step="any" className={`${input} mt-1.5`} value={form.latitude} onChange={e=>change('latitude',e.target.value)} placeholder="Clique no mapa ou informe" data-testid="input-package-latitude"/></label>
      <label className="text-xs font-semibold text-[#66766a]">Longitude<input type="number" step="any" className={`${input} mt-1.5`} value={form.longitude} onChange={e=>change('longitude',e.target.value)} placeholder="Clique no mapa ou informe" data-testid="input-package-longitude"/></label>
    </div>
    <div>
      <p className="mb-2 text-xs font-semibold text-[#66766a]">Ponto no mapa <span className="font-normal text-[#899087]">· clique para preencher as coordenadas</span></p>
      <MapPointPicker latitude={latitude} longitude={longitude} onPick={point=>setForm(v=>({...v,latitude:point[0].toFixed(6),longitude:point[1].toFixed(6)}))}/>
    </div>
    <label className="block text-xs font-semibold text-[#66766a]">Transportadora<input className={`${input} mt-1.5`} value={form.carrier} onChange={e=>change('carrier',e.target.value)} placeholder="Opcional" data-testid="input-package-carrier"/></label>
    <div className="flex justify-end pt-2"><button disabled={busy} className={`${btn} bg-[#203b38] text-[#f7f2e5]`} data-testid="button-save-package">{busy?'Salvando…':initial?'Salvar alterações':'Adicionar encomenda'} <ArrowRight size={15}/></button></div>
  </form>;
}

function Packages() {
  const q=useListPackages(); const client=useQueryClient(); const create=useCreatePackage(); const update=useUpdatePackage(); const del=useDeletePackage(); const imp=useImportPackages();
  const [search,setSearch]=useState(''); const [modal,setModal]=useState(false); const [editing,setEditing]=useState<Parcel|null>(null); const [csvMessage,setCsvMessage]=useState('');
  const list=q.data||[]; const shown=list.filter(x=>`${x.recipient||''} ${x.address} ${x.city} ${x.trackingCode||''}`.toLowerCase().includes(search.toLowerCase()));
  const refresh=()=>{void client.invalidateQueries({queryKey:getListPackagesQueryKey()});void client.invalidateQueries({queryKey:getGetReportSummaryQueryKey(),exact:false});};
  const save=(data:PackageInput)=>{const options={onSuccess:()=>{void refresh();setModal(false);setEditing(null);toast.success('Encomenda salva');},onError:()=>toast.error('Não foi possível salvar a encomenda')}; if(editing)update.mutate({id:editing.id,data},options);else create.mutate({data},options);};
  const remove=(p:Parcel)=>{if(window.confirm(`Excluir a encomenda ${p.trackingCode||p.recipient||p.id}?`))del.mutate({id:p.id},{onSuccess:()=>{void refresh();toast.success('Encomenda removida')},onError:()=>toast.error('Não foi possível remover. Ela pode estar em uma rota ativa.')});};
  const fileRef=useRef<HTMLInputElement>(null);
  const importFile=async(file?:File)=>{if(!file)return;try{const text=await file.text();const lines=text.trim().split(/\r?\n/);const headers=lines.shift()!.split(',').map(x=>x.trim().replace(/^"|"$/g,'').toLowerCase());const rows=lines.map(line=>line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x=>x.trim().replace(/^"|"$/g,'')));const packages:PackageInput[]=rows.filter(row=>row.length>1).map(row=>{const at=(...names:string[])=>{const i=headers.findIndex(h=>names.includes(h));return i>=0?row[i]:''};return {trackingCode:at('trackingcode','tracking_code','codigo','código')||null,recipient:at('recipient','destinatario','destinatário','nome')||null,address:at('address','endereco','endereço'),district:at('district','bairro')||null,city:at('city','cidade'),carrier:at('carrier','transportadora')||null,latitude:at('latitude')?Number(at('latitude')):null,longitude:at('longitude')?Number(at('longitude')):null};}).filter(x=>x.address&&x.city);if(!packages.length){toast.error('CSV sem linhas válidas. Confira cabeçalhos de endereço e cidade.');return;}imp.mutate({data:{packages}},{onSuccess:r=>{void refresh();setCsvMessage(`${r.createdCount} adicionadas · ${r.duplicateCount} duplicadas ignoradas`);toast.success('Importação concluída');},onError:()=>toast.error('Falha ao importar CSV')});}catch{toast.error('Não foi possível ler esse CSV');}};
  return <Shell title="Encomendas" eyebrow="Carga e destinos"><PageHeading title="Sua lista de entregas." sub="Cadastre ou importe a carga. Coordenadas são necessárias para otimizar uma rota." action={<div className="flex gap-2"><button onClick={()=>fileRef.current?.click()} className={`${btn} border border-[#d9d3c3] bg-[#faf8f1]`} data-testid="button-import-csv"><Upload size={16}/> Importar CSV</button><button onClick={()=>{setEditing(null);setModal(true)}} className={`${btn} bg-[#203b38] text-white`} data-testid="button-add-package"><Plus size={17}/> Adicionar</button><input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={e=>void importFile(e.target.files?.[0])} data-testid="input-csv-file"/></div>}/>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="relative w-full max-w-md"><Search size={17} className="absolute left-3.5 top-3.5 text-[#89948a]"/><input value={search} onChange={e=>setSearch(e.target.value)} className={`${input} pl-10`} placeholder="Buscar nome, endereço ou código" data-testid="input-search-packages"/></div><div className="text-xs text-[#828b80]">{shown.length} de {list.length} encomendas {imp.isPending&&<span className="ml-2">Importando…</span>}</div></div>
    {csvMessage&&<div className="mb-4 rounded-xl border border-[#d4decf] bg-[#e9eee5] px-4 py-3 text-sm text-[#4d6c58]" data-testid="status-csv-import">{csvMessage}</div>}
    {q.isLoading?<Skeleton/>:q.isError?<LoadError retry={()=>void q.refetch()}/>:shown.length?<div className="rp-card px-4 sm:px-6"><div className="hidden grid-cols-[1fr_1fr_120px_120px] gap-4 border-b border-[#e5e0d4] py-3 text-[10px] font-bold uppercase tracking-[.13em] text-[#93968e] sm:grid"><span>Destinatário / código</span><span>Destino</span><span>Status</span><span className="text-right">Ações</span></div>{shown.map(p=><PackageRow key={p.id} item={p} onEdit={p=>{setEditing(p);setModal(true)}} onDelete={remove}/>)}</div>:<Empty title={search?'Nada encontrado':'Sua lista está vazia'} body={search?'Tente buscar por outro nome, endereço ou código.':'Adicione sua carga manualmente ou importe uma planilha CSV.'} action={!search&&<button onClick={()=>setModal(true)} className={`${btn} bg-[#203b38] text-white`}><Plus size={16}/> Adicionar encomenda</button>}/>}
    <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#e3ddcf] bg-[#f7f4eb] p-3 text-xs leading-5 text-[#838b7f]"><CircleAlert size={15} className="mt-0.5 shrink-0 text-[#a28d4d]"/>Registros marcados como DEMO são fictícios. CSVs com encomendas repetidas serão deduplicados pelo servidor.</div>
    {modal&&<Modal title={editing?'Editar encomenda':'Nova encomenda'} onClose={()=>setModal(false)}><PackageForm initial={editing} busy={create.isPending||update.isPending} onSubmit={save}/></Modal>}
  </Shell>;
}

function Plan() {
  const pq=useListPackages(); const profile=useGetProfile(); const client=useQueryClient(); const optimize=useOptimizeRoute();
  const parcels=(pq.data||[]).filter(p=>p.status==='pending');
  const [selected,setSelected]=useState<number[]>([]);
  const [origin,setOrigin]=useState(''); const [lat,setLat]=useState(''); const [lng,setLng]=useState('');
  const [result,setResult]=useState<Awaited<ReturnType<typeof optimize.mutateAsync>>|null>(null);
  useEffect(()=>{if(profile.data){setOrigin(profile.data.defaultOriginAddress||'');setLat(profile.data.defaultOriginLat?.toString()||'');setLng(profile.data.defaultOriginLng?.toString()||'');}},[profile.data]);
  const toggle=(id:number)=>setSelected(v=>v.includes(id)?v.filter(x=>x!==id):[...v,id]);
  const doOptimize=(e:FormEvent)=>{e.preventDefault();if(selected.length===0){toast.error('Selecione pelo menos uma encomenda');return;}if(!origin.trim()||lat===''||lng===''){toast.error('Informe o endereço e as coordenadas da origem');return;}const missing=parcels.filter(p=>selected.includes(p.id)&& (p.latitude==null||p.longitude==null));if(missing.length){toast.error(`${missing.length} encomenda(s) sem coordenadas. Edite os registros antes de planejar.`);return;}optimize.mutate({data:{packageIds:selected,profile:'shortest_distance',originAddress:origin,originLat:Number(lat),originLng:Number(lng)}},{onSuccess:r=>{setResult(r);void client.invalidateQueries({queryKey:getListRoutesQueryKey()});toast.success('Rota otimizada pela menor distância geográfica');},onError:()=>toast.error('Não foi possível otimizar. Verifique os dados e tente novamente.')});};
  const stops=result?.stops||[];
  const routePoints=useMemo<LatLngTuple[]>(()=>result?[[result.originLat,result.originLng],...result.stops.map(s=>[s.package.latitude!,s.package.longitude!] as LatLngTuple)]:[],[result]);
  return <Shell title="Planejar uma rota" eyebrow="Otimização geográfica"><PageHeading title="Monte uma rota mais enxuta." sub="O otimizador disponível minimiza a distância geográfica entre coordenadas informadas. Não considera ruas, trânsito ou condições de risco."/>
    <div className="grid gap-5 xl:grid-cols-[.82fr_1.18fr]">
      <div className="space-y-5">
        <div className="rp-card p-5 sm:p-6"><div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e7eee4] text-[#55745e]"><LocateFixed size={19}/></span><div><h2 className="font-bold">Ponto de partida</h2><p className="text-xs text-[#858c82]">Use coordenadas reais que você conhece</p></div></div>
          <form onSubmit={doOptimize} className="space-y-3"><label className="block text-xs font-semibold text-[#657568]">Endereço da origem<input required value={origin} onChange={e=>setOrigin(e.target.value)} className={`${input} mt-1.5`} placeholder="Ex.: Rua das Flores, 120" data-testid="input-origin-address"/></label><div className="grid grid-cols-2 gap-3"><label className="text-xs font-semibold text-[#657568]">Latitude<input required type="number" step="any" value={lat} onChange={e=>setLat(e.target.value)} className={`${input} mt-1.5`} placeholder="-3.73" data-testid="input-origin-latitude"/></label><label className="text-xs font-semibold text-[#657568]">Longitude<input required type="number" step="any" value={lng} onChange={e=>setLng(e.target.value)} className={`${input} mt-1.5`} placeholder="-38.49" data-testid="input-origin-longitude"/></label></div>
            <MapPointPicker latitude={lat!==''&&Number.isFinite(Number(lat))?Number(lat):null} longitude={lng!==''&&Number.isFinite(Number(lng))?Number(lng):null} height="h-[190px]" onPick={point=>{setLat(point[0].toFixed(6));setLng(point[1].toFixed(6));}}/>
            <div className="rounded-xl bg-[#f1efe7] p-3 text-xs leading-5 text-[#7b847a]">Perfil disponível <strong className="text-[#334e42]">Menor distância</strong> · distância geográfica em linha de coordenadas.</div>
            <button disabled={optimize.isPending} className={`${btn} w-full bg-[#203b38] py-3 text-[#f8f4e9]`} data-testid="button-optimize-route"><Compass size={16}/>{optimize.isPending?'Calculando ordem…':'Otimizar rota'} <ArrowRight size={16}/></button>
          </form>
        </div>
        <div className="rp-card p-5"><div className="mb-3 flex items-center justify-between"><div><h2 className="font-bold">Encomendas pendentes</h2><p className="mt-1 text-xs text-[#858c82]">{selected.length} selecionada(s) · {parcels.length} disponíveis</p></div><button onClick={()=>setSelected(selected.length===parcels.length?[]:parcels.map(p=>p.id))} className="text-xs font-bold text-[#54745e]" data-testid="button-toggle-all">{selected.length===parcels.length?'Limpar':'Selecionar todas'}</button></div>
          {pq.isLoading?<Skeleton rows={2}/>:pq.isError?<LoadError retry={()=>void pq.refetch()}/>:parcels.length?<div className="max-h-[340px] space-y-2 overflow-auto">{parcels.map(p=>{const valid=p.latitude!=null&&p.longitude!=null;return <label key={p.id} className={cls('flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition',selected.includes(p.id)?'border-[#78937a] bg-[#edf1e8]':'border-[#e7e2d7] bg-[#fffdf7]')}><input type="checkbox" checked={selected.includes(p.id)} onChange={()=>toggle(p.id)} className="mt-1 accent-[#426652]" data-testid={`checkbox-package-${p.id}`}/><div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{p.recipient||p.trackingCode||`Encomenda ${p.id}`}</div><div className="mt-1 truncate text-xs text-[#828a80]">{p.address}, {p.city}</div><div className={cls('mt-1 text-[10px] font-semibold',valid?'text-[#64806b]':'text-[#a45a4b]')}>{valid?`${p.latitude}, ${p.longitude}`:'Coordenadas ausentes'}</div></div></label>})}</div>:<Empty title="Nenhuma encomenda pendente" body="Cadastre ou importe sua próxima carga."/>}</div>
      </div>
      <div className="rp-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#e6e1d5] px-5 py-4"><div><h2 className="font-bold">Mapa de paradas</h2><p className="mt-1 text-xs text-[#858c82]">Mapa interativo com as coordenadas informadas</p></div>{result&&<span className="rounded-lg bg-[#e8eee4] px-2.5 py-1.5 text-[10px] font-bold text-[#56705c]">{stops.length} paradas</span>}</div>
        {result?<>
          <div className="mx-4 mt-4 h-[280px] overflow-hidden rounded-2xl border border-[#e4dfd3] sm:h-[360px]" data-testid="route-coordinate-map">
            <MapContainer center={routePoints[0]} zoom={13} scrollWheelZoom={false} className="h-full w-full">
              <TileLayer attribution={mapAttribution} url={mapUrl}/>
              <MapViewport points={routePoints}/>
              {routePoints.length>1&&<Polyline positions={routePoints} pathOptions={{color:'#4c705b',dashArray:'8 8',weight:4,opacity:.8}}/>}
              <Marker position={routePoints[0]} icon={numberMarkerIcon('S',true)}><Popup>Origem · {result.originAddress}</Popup></Marker>
              {stops.map((stop,index)=><Marker key={stop.id} position={[stop.package.latitude!,stop.package.longitude!]} icon={numberMarkerIcon(String(index+1))}><Popup>{index+1}. {stop.package.address}, {stop.package.city}</Popup></Marker>)}
            </MapContainer>
          </div>
          <div className="px-5 pt-3 text-[10px] text-[#858c82]">Mapa © OpenStreetMap · a linha mostra a sequência geográfica, não ruas ou trajeto viário.</div>
          <div className="flex items-center justify-between px-5 py-4"><div><div className="text-xs text-[#8a9087]">Distância planejada</div><div className="rp-mono mt-1 text-xl font-bold">{num(result.plannedDistanceKm)} km</div></div><Link href="/execute" className={`${btn} bg-[#f0c95b] text-[#203b38]`} data-testid="link-go-execute">Ir para execução <ArrowRight size={15}/></Link></div>
          <div className="space-y-1 px-4 pb-4">{stops.map((s,i)=><div key={s.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5"><span className="rp-mono grid h-7 w-7 place-items-center rounded-lg bg-[#e8eee4] text-xs font-bold text-[#526c59]">{String(i+1).padStart(2,'0')}</span><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{s.package.recipient||s.package.address}</div><div className="truncate text-xs text-[#899087]">{s.package.address}, {s.package.city}</div></div><MapPin size={15} className="text-[#768a79]"/></div>)}</div>
        </>:<div className="flex min-h-[480px] flex-col items-center justify-center px-8 text-center"><div className="rp-grid grid h-24 w-24 place-items-center rounded-full border border-[#ddd8ca] bg-[#f5f2e8] text-[#68806c]"><RouteIcon size={34}/></div><h3 className="mt-5 font-bold">A rota aparece aqui</h3><p className="mt-2 max-w-sm text-sm leading-6 text-[#81897f]">Selecione encomendas com coordenadas e informe sua origem. A ordem será otimizada por distância geográfica.</p></div>}
      </div>
    </div>
    <div className="mt-4 rounded-xl border border-[#e1dbcf] bg-[#f7f4eb] p-3 text-xs leading-5 text-[#81877c]">Importante: este cálculo não representa distância viária e não inclui trânsito, pedágios ou dados de segurança. O mapa usa coordenadas fornecidas e mostra apenas a ordem geográfica das paradas.</div>
  </Shell>;
}

function Execute() {
  const q=useListRoutes(); const client=useQueryClient(); const start=useStartRoute(); const mark=useUpdateRouteStop(); const complete=useCompleteRoute();
  const routesList=q.data||[]; const active=routesList.find(r=>r.status==='in_progress'); const planned=routesList.find(r=>r.status==='planned');
  const [failure,setFailure]=useState<number|null>(null); const [reason,setReason]=useState(''); const [finish,setFinish]=useState(false); const [km,setKm]=useState('');
  const refresh=()=>{void client.invalidateQueries({queryKey:getListRoutesQueryKey()});void client.invalidateQueries({queryKey:getListPackagesQueryKey()});void client.invalidateQueries({queryKey:getListTransactionsQueryKey()});void client.invalidateQueries({queryKey:getGetReportSummaryQueryKey(),exact:false});};
  const openMaps=(p:Parcel)=>{if(p.latitude==null||p.longitude==null){toast.error('Esta parada não tem coordenadas');return;}window.open(`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}&travelmode=driving`,'_blank','noopener,noreferrer');};
  const markStop=(routeId:number,stopId:number,status:'delivered'|'failed',failureReason?:string)=>mark.mutate({id:routeId,stopId,data:{status,failureReason:failureReason||null}},{onSuccess:refresh,onError:()=>toast.error('Não foi possível atualizar a parada')});
  const finishRoute=()=>{if(!active)return;complete.mutate({id:active.id,data:{actualDistanceKm:km===''?null:Number(km)}},{onSuccess:()=>{refresh();setFinish(false);toast.success('Turno finalizado')},onError:()=>toast.error('Não foi possível encerrar a rota')});};
  const next=active?.stops.find(s=>s.status==='pending');
  return <Shell title="Execução da rota" eyebrow="Em campo"><PageHeading title="Uma parada de cada vez." sub="Abra a navegação externa e registre o resultado real de cada tentativa."/>
    {q.isLoading?<Skeleton rows={3}/>:q.isError?<LoadError retry={()=>void q.refetch()}/>:active?<div className="grid gap-5 xl:grid-cols-[.72fr_1.28fr]">
      <div className="space-y-4"><div className="rounded-[22px] bg-[#203b38] p-5 text-[#f6f2e5]"><div className="flex items-center justify-between"><div className="text-[10px] font-bold uppercase tracking-[.15em] text-[#bac7b8]">Rota ativa</div><span className="rounded-lg bg-[#39594c] px-2 py-1 text-[10px] font-bold text-[#d6e4d2]">EM ANDAMENTO</span></div><div className="rp-display mt-5 text-3xl font-bold">{active.stops.filter(s=>s.status!=='pending').length}<span className="text-[#a9b7aa]"> / {active.stops.length}</span></div><div className="mt-1 text-sm text-[#c2cbbd]">paradas concluídas</div><div className="mt-5 h-2 overflow-hidden rounded-full bg-[#3b554c]"><div className="h-full rounded-full bg-[#f0c95b]" style={{width:`${active.stops.length?active.stops.filter(s=>s.status!=='pending').length/active.stops.length*100:0}%`}}/></div><div className="mt-4 flex justify-between text-xs text-[#c2cbbd]"><span>Planejado</span><span className="rp-mono">{num(active.plannedDistanceKm)} km</span></div></div>
        {next?<div className="rp-card p-5"><div className="text-[10px] font-bold uppercase tracking-[.15em] text-[#7c8a7e]">Próxima parada · #{next.position}</div><h2 className="mt-3 text-xl font-bold">{next.package.recipient||next.package.trackingCode||'Destinatário'}</h2><p className="mt-1 text-sm leading-6 text-[#788279]">{next.package.address}, {next.package.district?`${next.package.district}, `:''}{next.package.city}</p><button onClick={()=>openMaps(next.package)} className={`${btn} mt-5 w-full bg-[#f0c95b] text-[#203b38]`} data-testid="button-open-navigation"><ExternalLink size={16}/> Abrir no Google Maps</button><div className="mt-2 text-center text-[10px] text-[#92968d]">A navegação abre em outro aplicativo</div></div>:<div className="rp-card p-5 text-center"><CheckCircle2 className="mx-auto text-[#62836b]"/><p className="mt-2 font-bold">Todas as paradas registradas</p><p className="mt-1 text-xs text-[#858c82]">Finalize a rota para fechar o turno.</p></div>}
        <button onClick={()=>setFinish(true)} className={`${btn} w-full border border-[#d9d3c3] bg-[#faf8f1]`} data-testid="button-finish-route">Finalizar turno <Check size={16}/></button>
      </div>
      <div className="rp-card p-4 sm:p-6"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-bold">Paradas da rota</h2><p className="mt-1 text-xs text-[#858c82]">{active.originAddress} · distância planejada {num(active.plannedDistanceKm)} km</p></div><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#e8eee4] text-[#58765f]"><RouteIcon size={18}/></span></div>
        <div className="space-y-3">{active.stops.map(s=><div key={s.id} className="rounded-2xl border border-[#e7e2d7] bg-[#fffdf7] p-4" data-testid={`route-stop-${s.id}`}><div className="flex items-start gap-3"><span className={cls('rp-mono grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-bold',s.status==='delivered'?'bg-[#e1ebde] text-[#52725b]':s.status==='failed'?'bg-[#f1e0db] text-[#a15849]':'bg-[#e9ece4] text-[#617466]')}>{String(s.position).padStart(2,'0')}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="font-bold">{s.package.recipient||s.package.trackingCode||'Destinatário'}</span><span className={cls('rounded-md px-2 py-0.5 text-[9px] font-bold uppercase',s.status==='pending'?'bg-[#f3e9c5] text-[#836d28]':s.status==='delivered'?'bg-[#e1ebde] text-[#52725b]':'bg-[#f1e0db] text-[#a15849]')}>{s.status==='pending'?'Pendente':s.status==='delivered'?'Entregue':'Falhou'}</span></div><p className="mt-1 text-xs leading-5 text-[#828a80]">{s.package.address}, {s.package.city}</p>{s.failureReason&&<p className="mt-1 text-xs text-[#a45a4b]">Motivo: {s.failureReason}</p>}</div><button onClick={()=>openMaps(s.package)} className="rounded-lg p-2 text-[#67806e] hover:bg-[#e9eee6]" aria-label="Abrir navegação"><ExternalLink size={16}/></button></div>
          {s.status==='pending'&&<div className="mt-3 flex gap-2 pl-11"><button disabled={mark.isPending} onClick={()=>markStop(active.id,s.id,'delivered')} className={`${btn} flex-1 bg-[#e2ebde] px-2 py-2 text-xs text-[#45664f]`} data-testid={`button-delivered-${s.id}`}><Check size={14}/> Entregue</button><button onClick={()=>{setFailure(s.id);setReason('')}} className={`${btn} flex-1 bg-[#f3e4de] px-2 py-2 text-xs text-[#a35c4c]`} data-testid={`button-failed-${s.id}`}><X size={14}/> Não entregue</button></div>}
        </div>)}</div>
      </div>
    </div>:planned?<div className="rp-card mx-auto max-w-2xl p-6 text-center sm:p-10"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f2e9c8] text-[#806c2d]"><Navigation size={24}/></span><h2 className="rp-display mt-5 text-3xl font-bold">Rota pronta para sair</h2><p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#7d857a]">{planned.stops.length} paradas · {num(planned.plannedDistanceKm)} km planejados. Inicie quando estiver pronto para registrar as entregas.</p><button onClick={()=>start.mutate({id:planned.id},{onSuccess:refresh,onError:()=>toast.error('Não foi possível iniciar a rota')})} disabled={start.isPending} className={`${btn} mt-6 bg-[#203b38] text-white`} data-testid="button-start-route">{start.isPending?'Iniciando…':'Iniciar rota'} <ArrowRight size={15}/></button></div>:<div className="space-y-5"><Empty title="Nenhuma rota para executar" body="Planeje uma rota com encomendas pendentes para começar seu turno." action={<Link href="/plan" className={`${btn} bg-[#203b38] text-white`} data-testid="link-start-planning">Planejar uma rota <ArrowRight size={15}/></Link>}/>{routesList.some(x=>x.status==='completed')&&<div className="rp-card p-5"><h2 className="font-bold">Rotas concluídas</h2><div className="mt-3 divide-y divide-[#e9e4d9]">{routesList.filter(x=>x.status==='completed').slice(0,5).map(x=><div key={x.id} className="flex items-center justify-between py-3 text-sm"><span>{shortDate(x.completedAt)} · {x.stops.length} paradas</span><span className="rp-mono text-xs">{x.actualDistanceKm==null?'km não informado':`${num(x.actualDistanceKm)} km reais`}</span></div>)}</div></div>}</div>}
    {failure!==null&&<Modal title="Registrar tentativa" onClose={()=>setFailure(null)}><p className="mb-4 text-sm text-[#778178]">Escolha um motivo para a entrega não concluída.</p><select className={input} value={reason} onChange={e=>setReason(e.target.value)} data-testid="select-failure-reason"><option value="">Selecione o motivo</option><option value="Destinatário ausente">Destinatário ausente</option><option value="Endereço não localizado">Endereço não localizado</option><option value="Recusa do destinatário">Recusa do destinatário</option><option value="Local fechado">Local fechado</option><option value="Outro">Outro</option></select><button disabled={!reason} onClick={()=>{if(active)markStop(active.id,failure,'failed',reason);setFailure(null)}} className={`${btn} mt-4 w-full bg-[#203b38] text-white`} data-testid="button-confirm-failure">Salvar tentativa</button></Modal>}
    {finish&&<Modal title="Fechar este turno" onClose={()=>setFinish(false)}><p className="mb-4 text-sm leading-6 text-[#778178]">A distância real é opcional. Se você não sabe o valor, deixe em branco; nenhum quilômetro será estimado.</p><label className="block text-xs font-semibold text-[#657568]">Quilômetros reais (opcional)<input type="number" min="0" step="0.1" value={km} onChange={e=>setKm(e.target.value)} className={`${input} mt-1.5`} placeholder="Deixe em branco se indisponível" data-testid="input-actual-kilometers"/></label><button disabled={complete.isPending} onClick={finishRoute} className={`${btn} mt-5 w-full bg-[#203b38] text-white`} data-testid="button-confirm-finish">{complete.isPending?'Encerrando…':'Encerrar rota'} <Check size={15}/></button></Modal>}
  </Shell>;
}

function TransactionForm({ onSave, busy }: { onSave:(x:TransactionInput)=>void; busy:boolean }) {
  const [type,setType]=useState<'income'|'expense'>('income'); const [category,setCategory]=useState('delivery');
  const [amount,setAmount]=useState(''); const [description,setDescription]=useState('');
  const [date,setDate]=useState(localDateInput(new Date()));
  const submit=(e:FormEvent)=>{e.preventDefault();const value=Number(amount);if(value<=0||!Number.isFinite(value)){toast.error('Informe um valor maior que zero');return;}onSave({type,category:category as TransactionInput['category'],amount:value,description:description||null,transactionDate:date});};
  return <form onSubmit={submit} className="space-y-4">
    <div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>{setType('income');setCategory('delivery')}} className={cls('rounded-xl border py-3 text-sm font-bold',type==='income'?'border-[#68896d] bg-[#e6eee2] text-[#48664f]':'border-[#ddd8cc]') } data-testid="button-type-income">Entrada</button><button type="button" onClick={()=>{setType('expense');setCategory('fuel')}} className={cls('rounded-xl border py-3 text-sm font-bold',type==='expense'?'border-[#b7806f] bg-[#f2e4dd] text-[#995847]':'border-[#ddd8cc]')} data-testid="button-type-expense">Despesa</button></div>
    <label className="block text-xs font-semibold text-[#657568]">Valor<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} className={`${input} mt-1.5`} placeholder="0,00" data-testid="input-transaction-amount"/></label>
    <label className="block text-xs font-semibold text-[#657568]">Categoria<select value={category} onChange={e=>setCategory(e.target.value)} className={`${input} mt-1.5`} data-testid="select-transaction-category">{type==='income'?<><option value="delivery">Entrega</option><option value="daily">Diária</option><option value="other">Outro</option></>:<><option value="fuel">Combustível</option><option value="food">Alimentação</option><option value="maintenance">Manutenção</option><option value="daily">Diária</option><option value="other">Outro</option></>}</select></label>
    <label className="block text-xs font-semibold text-[#657568]">Descrição<input value={description} onChange={e=>setDescription(e.target.value)} className={`${input} mt-1.5`} placeholder="Opcional" data-testid="input-transaction-description"/></label>
    <label className="block text-xs font-semibold text-[#657568]">Data<input required type="date" value={date} onChange={e=>setDate(e.target.value)} className={`${input} mt-1.5`} data-testid="input-transaction-date"/></label>
    <button disabled={busy} className={`${btn} w-full bg-[#203b38] text-white`} data-testid="button-save-transaction">{busy?'Salvando…':'Salvar lançamento'} <ArrowRight size={15}/></button>
  </form>;
}

function Finance() {
  const q=useListTransactions(); const client=useQueryClient(); const create=useCreateTransaction(); const del=useDeleteTransaction();
  const [modal,setModal]=useState(false); const [filter,setFilter]=useState<'all'|'income'|'expense'>('all');
  const tx=q.data||[]; const shown=tx.filter(x=>filter==='all'||x.type===filter);
  const income=tx.filter(x=>x.type==='income').reduce((a,x)=>a+x.amount,0); const expenses=tx.filter(x=>x.type==='expense').reduce((a,x)=>a+x.amount,0);
  const refresh=()=>{void client.invalidateQueries({queryKey:getListTransactionsQueryKey()});void client.invalidateQueries({queryKey:getGetReportSummaryQueryKey(),exact:false});};
  const save=(data:TransactionInput)=>create.mutate({data},{onSuccess:()=>{refresh();setModal(false);toast.success('Lançamento salvo')},onError:()=>toast.error('Não foi possível salvar o lançamento')});
  const remove=(id:number,description:string|null)=>{if(window.confirm(`Remover o lançamento “${description||'sem descrição'}”?`))del.mutate({id},{onSuccess:()=>{refresh();toast.success('Lançamento removido')},onError:()=>toast.error('Não foi possível remover')});};
  return <Shell title="Financeiro" eyebrow="Ganhos e custos"><PageHeading title="O que entrou. O que saiu." sub="Entradas e despesas salvas por você; registros fictícios são identificados como DEMO." action={<button onClick={()=>setModal(true)} className={`${btn} bg-[#203b38] text-white`} data-testid="button-add-transaction"><Plus size={16}/> Novo lançamento</button>}/>
    {q.isLoading?<Skeleton rows={4}/>:q.isError?<LoadError retry={()=>void q.refetch()}/>:<>
      {tx.some(x=>x.isDemo)&&<div className="mb-4 rounded-xl border border-[#e6dcae] bg-[#f5edce] px-4 py-3 text-xs leading-5 text-[#75652f]">Os totais incluem lançamentos fictícios marcados como DEMO.</div>}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3"><Stat label="Ganhos salvos" value={money(income)} note="Entradas registradas" icon={ArrowDownLeft}/><Stat label="Despesas salvas" value={money(expenses)} note="Saídas registradas" icon={ArrowUpRight} tone="red"/><Stat label="Saldo registrado" value={money(income-expenses)} note="Ganhos menos despesas" icon={CircleDollarSign} tone="yellow"/></section>
      <section className="rp-card mt-5 overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e1d5] px-5 py-4"><div><h2 className="font-bold">Lançamentos</h2><p className="mt-1 text-xs text-[#858c82]">{tx.length} registros salvos</p></div><div className="flex rounded-xl bg-[#efede4] p-1">{(['all','income','expense'] as const).map(x=><button key={x} onClick={()=>setFilter(x)} className={cls('rounded-lg px-3 py-2 text-xs font-bold',filter===x?'bg-[#faf8f1] text-[#29433e] shadow-sm':'text-[#81877d]')} data-testid={`filter-transactions-${x}`}>{x==='all'?'Todos':x==='income'?'Entradas':'Despesas'}</button>)}</div></div>
        {shown.length?<div className="divide-y divide-[#e9e4d9] px-4 sm:px-5">{shown.map(x=><div key={x.id} className="flex items-center gap-3 py-4" data-testid={`row-transaction-${x.id}`}><span className={cls('grid h-10 w-10 shrink-0 place-items-center rounded-xl',x.type==='income'?'bg-[#e3ebdf] text-[#52735c]':'bg-[#f2e3dc] text-[#a45a4b]')}>{x.type==='income'?<ArrowDownLeft size={18}/>:<ArrowUpRight size={18}/>}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="truncate text-sm font-bold">{x.description||({delivery:'Entrega',daily:'Diária',fuel:'Combustível',food:'Alimentação',maintenance:'Manutenção',other:'Outro'}[x.category]||x.category)}</span>{x.isDemo&&<span className="rounded bg-[#f3e8bf] px-1.5 py-0.5 text-[9px] font-bold text-[#806a27]">DEMO</span>}</div><div className="mt-1 text-xs text-[#8b9288]">{shortDate(x.transactionDate)} · {x.category}</div></div><div className={cls('rp-mono text-sm font-bold',x.type==='income'?'text-[#52735c]':'text-[#a45a4b]')}>{x.type==='income'?'+':'−'}{money(x.amount)}</div><button onClick={()=>remove(x.id,x.description)} className="rounded-lg p-2 text-[#a45a4b] hover:bg-[#f2e3dc]" aria-label="Remover lançamento" data-testid={`button-delete-transaction-${x.id}`}><Trash2 size={16}/></button></div>)}</div>:<div className="p-5"><Empty title={filter==='all'?'Nenhum lançamento salvo':'Nenhum registro neste filtro'} body="Registre ganhos e despesas do turno para acompanhar o saldo real." action={filter==='all'&&<button onClick={()=>setModal(true)} className={`${btn} bg-[#203b38] text-white`}><Plus size={15}/> Lançar primeiro valor</button>}/></div>}
      </section>
      <div className="mt-4 rounded-xl border border-[#e2dccf] bg-[#f7f4eb] p-3 text-xs leading-5 text-[#858b81]">Combustível e outros custos não são estimados. Remuneração por entrega ou diária só é registrada automaticamente se você configurar esse valor no perfil; os demais lançamentos são manuais.</div>
    </>}
    {modal&&<Modal title="Novo lançamento" onClose={()=>setModal(false)}><TransactionForm busy={create.isPending} onSave={save}/></Modal>}
  </Shell>;
}

function Reports() {
  const today=new Date(); const first=localDateInput(new Date(today.getFullYear(),today.getMonth(),1)); const last=localDateInput(today);
  const [from,setFrom]=useState(first); const [to,setTo]=useState(last);
  const params=useMemo(()=>({from,to}),[from,to]);
  const q=useGetReportSummary(params);
  const packagesQuery=useListPackages();
  const transactionsQuery=useListTransactions();
  const hasDemo=(packagesQuery.data||[]).some(x=>x.isDemo)||(transactionsQuery.data||[]).some(x=>x.isDemo);
  const r=q.data;
  const exportCsv=()=>{if(!r)return;const rows:(string|number)[][]=[['Métrica','Valor'],['Encomendas recebidas',r.packagesReceived],['Entregues',r.packagesDelivered],['Falhas',r.packagesFailed],['Pendentes',r.packagesPending],['Rotas concluídas',r.routesCompleted],['Quilômetros reais',r.actualKilometers],['Ganhos brutos',r.grossIncome],['Despesas',r.expenses],['Lucro líquido',r.netProfit],['Dias ativos',r.activeDays]];if(hasDemo)rows.push(['Observação','Este resumo inclui registros DEMO fictícios.']);const blob=new Blob([rows.map(row=>row.map(x=>`"${String(x).replaceAll('"','""')}"`).join(';')).join('\n')],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`rotapilot-${from}-${to}.csv`;a.click();URL.revokeObjectURL(a.href);};
  return <Shell title="Relatórios" eyebrow="Resumo do período"><PageHeading title="Seu trabalho, em números." sub="Resumo calculado a partir de encomendas, rotas e lançamentos registrados." action={<button onClick={exportCsv} disabled={!r} className={`${btn} border border-[#d9d3c3] bg-[#faf8f1]`} data-testid="button-export-report"><Download size={16}/> Exportar CSV</button>}/>
    <div className="rp-card mb-5 flex flex-wrap items-end gap-3 p-4"><label className="text-xs font-semibold text-[#657568]">De<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)} className={`${input} mt-1.5 min-w-[170px]`} data-testid="input-report-from"/></label><label className="text-xs font-semibold text-[#657568]">Até<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)} className={`${input} mt-1.5 min-w-[170px]`} data-testid="input-report-to"/></label><span className="pb-3 text-xs text-[#858c82]"><CalendarDays size={14} className="mr-1 inline"/>Período selecionado</span></div>
    {q.isLoading?<Skeleton rows={4}/>:q.isError?<LoadError retry={()=>void q.refetch()}/>:r?<>{hasDemo&&<div className="mb-4 rounded-xl border border-[#e6dcae] bg-[#f5edce] px-4 py-3 text-xs leading-5 text-[#75652f]" data-testid="banner-report-demo">Este resumo inclui dados fictícios DEMO. A observação também será incluída no CSV exportado.</div>}<div className="mb-4 flex items-center justify-between text-xs text-[#7e887e]"><span>{shortDate(r.from)} — {shortDate(r.to)}</span><span>Período baseado nos seus registros</span></div><section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Stat label="Encomendas recebidas" value={String(r.packagesReceived)} note={`${r.packagesPending} ainda pendentes`} icon={Box}/>
      <Stat label="Entregas concluídas" value={String(r.packagesDelivered)} note={`${r.packagesFailed} tentativas sem sucesso`} icon={PackageCheck}/>
      <Stat label="Rotas concluídas" value={String(r.routesCompleted)} note="Turnos encerrados" icon={RouteIcon}/>
      <Stat label="Quilômetros reais" value={`${num(r.actualKilometers)} km`} note={r.actualKilometers>0?'Distância informada no encerramento':'Sem quilometragem real informada'} icon={Gauge} tone="yellow"/>
      <Stat label="Ganhos brutos" value={money(r.grossIncome)} note="Lançamentos de entrada" icon={ArrowDownLeft}/>
      <Stat label="Despesas" value={money(r.expenses)} note="Lançamentos de saída" icon={ArrowUpRight} tone="red"/>
      <Stat label="Resultado líquido" value={money(r.netProfit)} note="Ganhos menos despesas" icon={CircleDollarSign} tone="yellow"/>
      <Stat label="Dias ativos" value={String(r.activeDays)} note={`${r.deliveryCount} entregas registradas`} icon={CalendarDays}/>
    </section><div className="mt-5 rounded-2xl border border-[#e2dccf] bg-[#f7f4eb] p-4 text-sm leading-6 text-[#7e877c]">Quilometragem em branco permanece indisponível; não estimamos distância real. Este resumo não substitui comprovantes fiscais ou contabilidade.</div></>:<Empty title="Nenhum resumo disponível" body="Escolha um período diferente ou registre suas operações."/>}
  </Shell>;
}

function Profile() {
  const q=useGetProfile(); const client=useQueryClient(); const saveProfile=useSaveProfile();
  const [form,setForm]=useState<DriverProfileInput>({name:'',email:'',phone:'',vehicleType:'',consumptionKmPerLiter:null,fuelPricePerLiter:null,additionalCostPerKm:null,paymentMode:'manual',paymentRate:null,defaultOriginAddress:'',defaultOriginLat:null,defaultOriginLng:null});
  const [ready,setReady]=useState(false);
  useEffect(()=>{if(q.data&&!ready){setForm({name:q.data.name,email:q.data.email,phone:q.data.phone,vehicleType:q.data.vehicleType,consumptionKmPerLiter:q.data.consumptionKmPerLiter,fuelPricePerLiter:q.data.fuelPricePerLiter,additionalCostPerKm:q.data.additionalCostPerKm,paymentMode:q.data.paymentMode,paymentRate:q.data.paymentRate,defaultOriginAddress:q.data.defaultOriginAddress,defaultOriginLat:q.data.defaultOriginLat,defaultOriginLng:q.data.defaultOriginLng});setReady(true);}},[q.data,ready]);
  const text=(key:keyof DriverProfileInput,value:string)=>setForm(s=>({...s,[key]:value||null}));
  const numeric=(key:keyof DriverProfileInput,value:string)=>setForm(s=>({...s,[key]:value===''?null:Number(value)}));
  const submit=(e:FormEvent)=>{e.preventDefault();saveProfile.mutate({data:form},{onSuccess:()=>{void client.invalidateQueries({queryKey:getGetProfileQueryKey()});toast.success('Perfil atualizado')},onError:()=>toast.error('Não foi possível salvar seu perfil')});};
  if(q.isLoading)return <Shell title="Meu perfil" eyebrow="Preferências"><Skeleton rows={4}/></Shell>;
  if(q.isError)return <Shell title="Meu perfil" eyebrow="Preferências"><LoadError retry={()=>void q.refetch()}/></Shell>;
  return <Shell title="Meu perfil" eyebrow="Preferências"><PageHeading title="Seu jeito de trabalhar." sub="Essas informações ajudam a contextualizar seus custos e o ponto de partida das rotas."/>
    <form onSubmit={submit} className="grid gap-5 xl:grid-cols-[1fr_.72fr]">
      <div className="space-y-5"><section className="rp-card p-5 sm:p-6"><div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e6eee2] text-[#55745e]"><Bike size={19}/></span><div><h2 className="font-bold">Seus dados</h2><p className="text-xs text-[#858c82]">Contato e veículo de trabalho</p></div></div><div className="grid gap-4 sm:grid-cols-2"><label className="text-xs font-semibold text-[#657568]">Nome<input value={form.name||''} onChange={e=>text('name',e.target.value)} className={`${input} mt-1.5`} placeholder="Seu nome" data-testid="input-profile-name"/></label><label className="text-xs font-semibold text-[#657568]">E-mail<input type="email" value={form.email||''} onChange={e=>text('email',e.target.value)} className={`${input} mt-1.5`} placeholder="voce@email.com" data-testid="input-profile-email"/></label><label className="text-xs font-semibold text-[#657568]">Telefone<input value={form.phone||''} onChange={e=>text('phone',e.target.value)} className={`${input} mt-1.5`} placeholder="(11) 99999-9999" data-testid="input-profile-phone"/></label><label className="text-xs font-semibold text-[#657568]">Veículo<input value={form.vehicleType||''} onChange={e=>text('vehicleType',e.target.value)} className={`${input} mt-1.5`} placeholder="Moto, carro, bicicleta…" data-testid="input-profile-vehicle"/></label></div></section>
        <section className="rp-card p-5 sm:p-6"><div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#f3eac7] text-[#8a7429]"><Wallet size={19}/></span><div><h2 className="font-bold">Custos e remuneração</h2><p className="text-xs text-[#858c82]">Custos são referências; pagamentos configurados podem gerar entradas automáticas</p></div></div><div className="grid gap-4 sm:grid-cols-2"><label className="text-xs font-semibold text-[#657568]">Forma de pagamento<select value={form.paymentMode||'manual'} onChange={e=>setForm(s=>({...s,paymentMode:e.target.value as DriverProfileInput['paymentMode']}))} className={`${input} mt-1.5`} data-testid="select-payment-mode"><option value="manual">Manual</option><option value="per_delivery">Por entrega</option><option value="per_package">Por encomenda</option><option value="daily">Diária</option></select></label><label className="text-xs font-semibold text-[#657568]">Valor da remuneração (R$)<input type="number" min="0" step="0.01" value={form.paymentRate??''} onChange={e=>numeric('paymentRate',e.target.value)} className={`${input} mt-1.5`} placeholder="Opcional" data-testid="input-payment-rate"/></label><label className="text-xs font-semibold text-[#657568]">Consumo (km/l)<input type="number" min="0" step="0.1" value={form.consumptionKmPerLiter??''} onChange={e=>numeric('consumptionKmPerLiter',e.target.value)} className={`${input} mt-1.5`} placeholder="Opcional" data-testid="input-consumption"/></label><label className="text-xs font-semibold text-[#657568]">Preço do combustível (R$/l)<input type="number" min="0" step="0.01" value={form.fuelPricePerLiter??''} onChange={e=>numeric('fuelPricePerLiter',e.target.value)} className={`${input} mt-1.5`} placeholder="Opcional" data-testid="input-fuel-price"/></label><label className="text-xs font-semibold text-[#657568] sm:col-span-2">Custo adicional por km (R$)<input type="number" min="0" step="0.01" value={form.additionalCostPerKm??''} onChange={e=>numeric('additionalCostPerKm',e.target.value)} className={`${input} mt-1.5`} placeholder="Manutenção e outros custos, se desejar" data-testid="input-additional-cost"/></label></div></section></div>
      <div className="space-y-5"><section className="rp-card p-5 sm:p-6"><div className="mb-5 flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e6eee2] text-[#55745e]"><MapPin size={19}/></span><div><h2 className="font-bold">Origem padrão</h2><p className="text-xs text-[#858c82]">Ponto de saída usado ao planejar</p></div></div><label className="block text-xs font-semibold text-[#657568]">Endereço<input value={form.defaultOriginAddress||''} onChange={e=>text('defaultOriginAddress',e.target.value)} className={`${input} mt-1.5`} placeholder="Seu ponto de partida" data-testid="input-default-origin"/></label><div className="mt-4 grid grid-cols-2 gap-3"><label className="text-xs font-semibold text-[#657568]">Latitude<input type="number" step="any" value={form.defaultOriginLat??''} onChange={e=>numeric('defaultOriginLat',e.target.value)} className={`${input} mt-1.5`} placeholder="Opcional" data-testid="input-default-origin-lat"/></label><label className="text-xs font-semibold text-[#657568]">Longitude<input type="number" step="any" value={form.defaultOriginLng??''} onChange={e=>numeric('defaultOriginLng',e.target.value)} className={`${input} mt-1.5`} placeholder="Opcional" data-testid="input-default-origin-lng"/></label></div><div className="mt-3"><MapPointPicker latitude={form.defaultOriginLat??null} longitude={form.defaultOriginLng??null} onPick={point=>setForm(s=>({...s,defaultOriginLat:point[0],defaultOriginLng:point[1]}))}/></div><div className="mt-4 rounded-xl bg-[#f1efe7] p-3 text-xs leading-5 text-[#7c847a]">A origem não é geocodificada. Informe ou selecione latitude e longitude para usar no otimizador.</div></section><div className="rp-card p-5"><h3 className="font-bold">Lembrete de precisão</h3><p className="mt-2 text-sm leading-6 text-[#7b847a]">Os custos informados no perfil não alteram valores do financeiro. Registre valores reais separadamente em Financeiro.</p><button disabled={saveProfile.isPending} className={`${btn} mt-5 w-full bg-[#203b38] text-white`} data-testid="button-save-profile">{saveProfile.isPending?'Salvando…':'Salvar perfil'} <Check size={15}/></button></div></div>
    </form>
  </Shell>;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: { logoPlacement: 'inside' as const, logoLinkUrl: basePath || '/', logoImageUrl: `${window.location.origin}${basePath}/logo.svg` },
  variables: {
    colorPrimary: '#294943', colorForeground: '#203b38', colorMutedForeground: '#738078',
    colorDanger: '#a95043', colorBackground: '#faf8f1', colorInput: '#fffdf7',
    colorInputForeground: '#203b38', colorNeutral: '#203b38', fontFamily: 'DM Sans, sans-serif', borderRadius: '14px',
  },
  elements: {
    rootBox: 'w-full flex justify-center',
    cardBox: 'bg-[#faf8f1] rounded-2xl w-[440px] max-w-full overflow-hidden border border-[#ded9ca]',
    card: '!shadow-none !border-0 !bg-transparent !rounded-none',
    footer: '!shadow-none !border-0 !bg-transparent !rounded-none',
    headerTitle: 'text-[#203b38] font-bold tracking-tight',
    headerSubtitle: 'text-[#718078]',
    socialButtonsBlockButtonText: 'text-[#29433e] font-semibold',
    formFieldLabel: 'text-[#53685b] font-semibold',
    footerActionLink: 'text-[#426b52] font-semibold',
    footerActionText: 'text-[#778178]',
    dividerText: 'text-[#81877d]',
    identityPreviewEditButton: 'text-[#426b52]',
    formFieldSuccessText: 'text-[#426b52]',
    alertText: 'text-[#9d4f43]',
    logoBox: 'mb-4',
    logoImage: 'h-9',
    socialButtonsBlockButton: 'border-[#d9d3c3] bg-[#fffdf7] rounded-xl',
    formButtonPrimary: 'bg-[#294943] hover:bg-[#203b38] rounded-xl',
    formFieldInput: 'bg-[#fffdf7] border-[#d9d3c3] text-[#203b38] rounded-xl',
    footerAction: 'bg-transparent',
    dividerLine: 'bg-[#e4dfd4]',
    alert: 'bg-[#f3e3dd] border-[#ebc9bd]',
    otpCodeFieldInput: 'bg-[#fffdf7] border-[#d9d3c3]',
    formFieldRow: 'mb-4',
    main: 'gap-4',
  },
};
function SignInPage(){return <div className="rp-grid flex min-h-[100dvh] items-center justify-center bg-[#f2efe5] px-4 py-10"><div><div className="mb-5 text-center"><Brand/></div><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`}/></div></div>;}
function SignUpPage(){return <div className="rp-grid flex min-h-[100dvh] items-center justify-center bg-[#f2efe5] px-4 py-10"><div><div className="mb-5 text-center"><Brand/></div><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`}/></div></div>;}
function HomeRedirect(){const {isLoaded,isSignedIn}=useUser();if(isLoaded&&isSignedIn)return <Redirect to="/dashboard"/>;return <Landing/>;}
function RoutedErrorBoundary({children}:{children:ReactNode}){const [path]=useLocation();return <ErrorBoundary resetKey={path}>{children}</ErrorBoundary>;}

function RoutesView(){
  const [,setLocation]=useLocation();
  return <ClerkProvider publishableKey={clerkPubKey} proxyUrl={clerkProxyUrl} appearance={clerkAppearance}
    signInUrl={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`}
    localization={{signIn:{start:{title:'Bem-vindo de volta',subtitle:'Entre para acompanhar seu próximo turno'}},signUp:{start:{title:'Comece a pilotar melhor',subtitle:'Crie sua conta RotaPilot'}}}}
    routerPush={to=>setLocation(stripBase(to))} routerReplace={to=>setLocation(stripBase(to),{replace:true})}>
      <CacheInvalidator/><Toaster position="top-right" richColors/>
      <RoutedErrorBoundary><Switch>
        <Route path="/" component={HomeRedirect}/>
        <Route path="/sign-in/*?" component={SignInPage}/>
        <Route path="/sign-up/*?" component={SignUpPage}/>
        <Route path="/dashboard">{()=> <Protected><Dashboard/></Protected>}</Route>
        <Route path="/packages">{()=> <Protected><Packages/></Protected>}</Route>
        <Route path="/plan">{()=> <Protected><Plan/></Protected>}</Route>
        <Route path="/execute">{()=> <Protected><Execute/></Protected>}</Route>
        <Route path="/finance">{()=> <Protected><Finance/></Protected>}</Route>
        <Route path="/reports">{()=> <Protected><Reports/></Protected>}</Route>
        <Route path="/profile">{()=> <Protected><Profile/></Protected>}</Route>
        <Route component={NotFound}/>
      </Switch></RoutedErrorBoundary>
    </ClerkProvider>;
}

function App() {
  if(!clerkPubKey) throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY');
  return <QueryClientProvider client={queryClient}><WouterRouter base={basePath}><RoutesView/></WouterRouter></QueryClientProvider>;
}

export default App;
