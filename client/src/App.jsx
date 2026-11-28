
import React, { useState, useEffect, useCallback } from 'react';
import {
  Leaf,
  LayoutDashboard,
  UtensilsCrossed,
  BookOpen,
  ChartNoAxesCombined,
  UserRound,
  ChevronRight,
  RefreshCw,
  Plus,
  Flame,
  Dumbbell,
  Droplets,
  ArrowRight,
  Trash2,
  X,
  CheckCircle2,
  Menu
} from 'lucide-react';

const API = '/api';

const today = () => new Date().toLocaleDateString('en-CA');
const num = (value) => Number(value || 0);
const fmt = (value) => Math.round(num(value));

const blank = {
  name: '',
  sex: 'female',
  age: 22,
  height: 168,
  weight: 65,
  activity: 1.375,
  goal: 'maintain'
};

const activities = [
  { value: 1.2, label: 'Мінімальна активність' },
  { value: 1.375, label: 'Легка (1,2 тренування/тиждень)' },
  { value: 1.55, label: 'Помірна (3–5 тренувань/тиждень)' },
  { value: 1.725, label: 'Висока (6–7 тренувань/тиждень)' },
  { value: 1.9, label: 'Дуже висока активність' }
];

const goals = [
  { value: 'lose', label: 'Схуднення', emoji: '↘' },
  { value: 'maintain', label: 'Підтримка ваги', emoji: '→' },
  { value: 'gain', label: 'Набір маси', emoji: '↗' }
];

const categories = ['Сніданок', 'Перекус', 'Обід', 'Вечеря'];

async function request(path, options) {
  let response;

  try {
    response = await fetch(API + path, {
      headers: { 'Content-Type': 'application/json', 'X-NutriPlan': '1' },
      credentials: 'same-origin',
      ...options
    });
  } catch {
    throw new Error(
      'Немає зв’язку із сервером. Запустіть Node.js і PostgreSQL.'
    );
  }

  const data = response.status === 204
    ? null
    : await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error || 'Не вдалося виконати запит');
  }

  return data;
}

const dateLabel = (date) =>
  new Date(date.slice(0, 10) + 'T12:00:00').toLocaleDateString(
    'uk-UA',
    { day: 'numeric', month: 'short' }
  );

function App() {
  const [profileId, setProfileId] = useState(null);
  const [account, setAccount] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  useEffect(()=>{
    localStorage.removeItem('nutriplan_profile');
    request('/auth/me').then(a=>{setAccount(a);setProfileId(a?.profileId||null);}).catch(e=>setError(e.message)).finally(()=>setAuthLoading(false));
  },[]);
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(blank);
  const [tab, setTab] = useState('dashboard');
  const [recipes, setRecipes] = useState([]);
  const [measurements, setMeasurements] = useState([]);
  const [plan, setPlan] = useState(null);
  const [planDate, setPlanDate] = useState(today());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState(null);
  const [category, setCategory] = useState('Усі');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [measurement, setMeasurement] = useState({
    measured_on: today(),
    weight: '',
    waist: '',
    hips: '',
    chest: ''
  });

  const alertError = (err) => {
    setError(err.message);
    setTimeout(() => setError(''), 6000);
  };

  const refresh = useCallback(async (
    id = profileId,
    date = planDate
  ) => {
    if (!id) {
      setLoading(false);
      return;
    }

    try {
      const [p, r, m, pl] = await Promise.all([
        request('/profiles/' + id),
        request('/recipes'),
        request('/measurements/' + id),
        request('/plans/' + id + '?date=' + date)
      ]);

      setProfile(p);
      setForm({
        name: p.name,
        sex: p.sex,
        age: p.age,
        height: p.height,
        weight: p.weight,
        activity: num(p.activity),
        goal: p.goal
      });
      setRecipes(r);
      setMeasurements(m);
      setPlan(pl);
      setMeasurement((value) => ({
        ...value,
        weight: p.weight
      }));
    } catch (err) {
      alertError(err);

      if (err.message === 'Профіль не знайдено') {
        localStorage.removeItem('nutriplan_profile');
        setProfileId(null);
      }
    } finally {
      setLoading(false);
    }
  }, [profileId, planDate]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function saveProfile(event) {
    event.preventDefault();
    setBusy(true);

    try {
      const p = await request(
        profileId ? '/profiles/' + profileId : '/profiles',
        {
          method: profileId ? 'PUT' : 'POST',
          body: JSON.stringify(form)
        }
      );

      
      setProfileId(p.id);
      setEditing(false);
      setTab('dashboard');
      setNotice('Профіль успішно збережено');
      await refresh(p.id);
    } catch (err) {
      alertError(err);
    } finally {
      setBusy(false);
    }
  }

  function clearProfile(){
    setProfileId(null);setProfile(null);setForm({...blank});setPlan(null);setMeasurements([]);setSelected(null);setEditing(false);setTab('dashboard');setNotice('');setError('');setPlanDate(today());setMeasurement({measured_on:today(),weight:'',waist:'',hips:'',chest:''});
  }
  async function authenticate(event){
    event.preventDefault();setBusy(true);setError('');
    try{const a=await request('/auth/'+(register?'register':'login'),{method:'POST',body:JSON.stringify({email,password})});clearProfile();setAccount(a);setProfileId(a.profileId);setPassword('');}
    catch(e){alertError(e);}finally{setBusy(false);}
  }
  async function logout(){
    setBusy(true);try{await request('/auth/logout',{method:'POST'});clearProfile();setAccount(null);setEmail('');setPassword('');}catch(e){alertError(e);}finally{setBusy(false);}
  }
  async function deleteProfile(){
    if(!window.confirm('Видалити профіль, меню та всі заміри? Цю дію неможливо скасувати.'))return;
    setBusy(true);try{await request('/profiles/'+profileId,{method:'DELETE'});clearProfile();}catch(e){alertError(e);}finally{setBusy(false);}
  }
  async function generate() {
    setBusy(true);

    try {
      const result = await request(
        '/plans/' + profileId + '/generate',
        {
          method: 'POST',
          body: JSON.stringify({ date: planDate })
        }
      );

      setPlan(result);
      setNotice('Меню сформовано');
    } catch (err) {
      alertError(err);
    } finally {
      setBusy(false);
    }
  }

  async function addMeasurement(event) {
    event.preventDefault();
    setBusy(true);

    try {
      const data = Object.fromEntries(
        Object.entries(measurement).map(([key, value]) => [
          key,
          value === '' ? null : value
        ])
      );

      await request('/measurements/' + profileId, {
        method: 'POST',
        body: JSON.stringify(data)
      });

      setNotice('Заміри збережено');
      await refresh();
      setTab('progress');
    } catch (err) {
      alertError(err);
    } finally {
      setBusy(false);
    }
  }

  async function deleteMeasurement(id) {
    if (!window.confirm('Видалити цей запис?')) {
      return;
    }

    try {
      await request(
        '/measurements/' + profileId + '/' + id,
        { method: 'DELETE' }
      );

      await refresh();
    } catch (err) {
      alertError(err);
    }
  }

  const go = (page) => {
    setTab(page);
    setMobileMenu(false);
    setNotice('');
  };

  const nav = [
    ['dashboard', LayoutDashboard, 'Огляд'],
    ['menu', UtensilsCrossed, 'Моє меню'],
    ['recipes', BookOpen, 'Рецепти'],
    ['progress', ChartNoAxesCombined, 'Мої заміри'],
    ['profile', UserRound, 'Мій профіль']
  ];

  const meals = (plan?.meals || [])
    .map((meal) => ({
      ...meal,
      recipe: recipes.find((recipe) => recipe.id === meal.recipeId)
    }))
    .filter((meal) => meal.recipe);

  const totals = meals.reduce(
    (total, meal) => ({
      calories: total.calories +
        num(meal.recipe.calories) * meal.servings,
      protein: total.protein +
        num(meal.recipe.protein) * meal.servings,
      fat: total.fat +
        num(meal.recipe.fat) * meal.servings,
      carbs: total.carbs +
        num(meal.recipe.carbs) * meal.servings
    }),
    { calories: 0, protein: 0, fat: 0, carbs: 0 }
  );

  const changeDate = (value) => {
    setPlanDate(value);
    setPlan(null);
  };

  if (authLoading || loading) {
    return (
      <div className="loading">
        <Leaf size={42} />
        <p>Завантаження NutriPlan...</p>
      </div>
    );
  }

  if (!account) return <div className="auth-page"><div className="auth-card"><div className="logo"><Leaf/> NutriPlan</div><h2>{register?'Реєстрація':'Вхід до NutriPlan'}</h2><form className="form-grid" onSubmit={authenticate}><label className="full">Електронна пошта<input type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label><label className="full">Пароль<input type="password" required minLength={10} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} autoComplete={register?'new-password':'current-password'}/></label><button className="primary full" disabled={busy}>{register?'Зареєструватися':'Увійти'}</button></form>{error&&<p role="alert">{error}</p>}<button className="text-button" onClick={()=>{setRegister(!register);setError('');}}>{register?'Вже є обліковий запис? Увійти':'Немає облікового запису? Зареєструватися'}</button><p className="muted">Зберігаємо електронну пошту, параметри тіла, меню та заміри для роботи застосунку. Профіль і його дані можна видалити.</p></div></div>;
  if (!profileId || !profile || editing) {
    return (
      <div className="onboarding">
        <div className="onboard-art">
          <div className="logo light">
            <Leaf /> NutriPlan
          </div>

          <div className="onboard-copy">
            <div className="eyebrow">
              ПЛАНУВАННЯ ХАРЧУВАННЯ
            </div>
            <h1>Планування харчування</h1>
            <p>
              Розрахунок калорій, меню та записи вимірювань.
            </p>
          </div>

          <div className="onboard-photo" />
          <div className="onboard-bottom" />
        </div>

        <div className="onboard-form">
          <div className="onboard-head">
            <span className="pill">Налаштування профілю</span><button className="text-button" disabled={busy} onClick={logout}>Вийти</button>

            {editing && (
              <button
                className="text-button"
                onClick={() => setEditing(false)}
              >
                Скасувати
              </button>
            )}
          </div>

          <h2>
            {editing ? 'Редагування профілю' : 'Створення профілю'}
          </h2>

          <p className="muted">
            Заповни дані для розрахунку калорійності.
          </p>

          <form onSubmit={saveProfile} className="form-grid">
            <label className="full">
              Як тебе звати?
              <input
                required
                maxLength="80"
                value={form.name}
                onChange={(e) =>
                  setForm({ ...form, name: e.target.value })
                }
                placeholder="Твоє ім’я"
              />
            </label>

            <label>
              Стать
              <select
                value={form.sex}
                onChange={(e) =>
                  setForm({ ...form, sex: e.target.value })
                }
              >
                <option value="female">Жіноча</option>
                <option value="male">Чоловіча</option>
              </select>
            </label>

            <label>
              Вік, років
              <input
                type="number"
                min="16"
                max="100"
                required
                value={form.age}
                onChange={(e) =>
                  setForm({ ...form, age: e.target.value })
                }
              />
            </label>

            <label>
              Зріст, см
              <input
                type="number"
                min="120"
                max="230"
                required
                value={form.height}
                onChange={(e) =>
                  setForm({ ...form, height: e.target.value })
                }
              />
            </label>

            <label>
              Вага, кг
              <input
                type="number"
                step="0.1"
                min="30"
                max="350"
                required
                value={form.weight}
                onChange={(e) =>
                  setForm({ ...form, weight: e.target.value })
                }
              />
            </label>

            <label className="full">
              Рівень активності
              <select
                value={form.activity}
                onChange={(e) =>
                  setForm({
                    ...form,
                    activity: Number(e.target.value)
                  })
                }
              >
                {activities.map((activity) => (
                  <option
                    key={activity.value}
                    value={activity.value}
                  >
                    {activity.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="full">
              <div className="field-label">Твоя мета</div>

              <div className="goal-grid">
                {goals.map((goal) => (
                  <button
                    type="button"
                    key={goal.value}
                    className={
                      'goal-option ' +
                      (form.goal === goal.value ? 'chosen' : '')
                    }
                    onClick={() =>
                      setForm({ ...form, goal: goal.value })
                    }
                  >
                    <b>{goal.emoji}</b>
                    <span>{goal.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              disabled={busy}
              className="primary full submit"
              type="submit"
            >
              {busy ? 'Зберігаємо...' : 'Продовжити'}
              <ArrowRight size={18} />
            </button>
          </form>

          <p className="tiny">
            Розрахунки орієнтовні та не замінюють
            консультації лікаря чи дієтолога.
          </p>
        </div>

        {error && <div className="toast error">{error}</div>}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <aside className={
        'sidebar ' + (mobileMenu ? 'mobile-open' : '')
      }>
        <div className="logo">
          <Leaf size={29} /> NutriPlan
        </div>

        <div className="side-caption">РОЗДІЛИ</div>

        <nav>
          {nav.map(([id, Icon, label]) => (
            <button
              key={id}
              className={
                'nav-item ' + (tab === id ? 'active' : '')
              }
              onClick={() => go(id)}
            >
              <Icon size={20} />
              {label}

              {tab === id && (
                <ChevronRight
                  size={16}
                  className="nav-arrow"
                />
              )}
            </button>
          ))}
        </nav>

        <div className="side-spacer" />
      </aside>

      <div className="main">
        <header className="topbar">
          <button
            className="mobile-toggle"
            onClick={() => setMobileMenu(!mobileMenu)}
          >
            <Menu />
          </button>

          <span className="breadcrumb">
            Профіль
            <ChevronRight size={15} />
            <strong>
              {nav.find((item) => item[0] === tab)?.[2]}
            </strong>
          </span>

          <div className="top-profile">
            <div className="avatar">
              {profile.name[0]?.toUpperCase()}
            </div>
            <div>
              <strong>{profile.name}</strong>
            </div>
          </div>
        </header>

        <main className="content">
          {tab === 'dashboard' && (
            <>
              <div className="hero">
                <div>
                  <h1>Вітаємо, {profile.name}</h1>
                  <p>
                    Тут відображається розрахована добова
                    норма калорій та поживних речовин.
                  </p>
                </div>
              </div>

              <div className="section-heading">
                <h2>Добова норма</h2>
              </div>

              <div className="stat-grid">
                <Stat
                  icon={<Flame />}
                  color="peach"
                  label="Калорії"
                  value={profile.nutrition.target}
                  unit="ккал / день"
                />
                <Stat
                  icon={<Dumbbell />}
                  color="lavender"
                  label="Білки"
                  value={profile.nutrition.protein}
                  unit="г / день"
                />
                <Stat
                  icon={<Droplets />}
                  color="yellow"
                  label="Жири"
                  value={profile.nutrition.fat}
                  unit="г / день"
                />
                <Stat
                  icon={<Leaf />}
                  color="mint"
                  label="Вуглеводи"
                  value={profile.nutrition.carbs}
                  unit="г / день"
                />
              </div>
            </>
          )}

          {tab === 'menu' && (
            <>
              <PageHead
                title="Моє меню на день"
                description="Чотири прийоми їжі відповідно до добової калорійності."
              />

              <div className="menu-toolbar">
                <div>
                  <label className="field-label">
                    Дата меню
                  </label>
                  <input
                    type="date"
                    value={planDate}
                    onChange={(e) =>
                      changeDate(e.target.value)
                    }
                  />
                </div>

                <button
                  className="primary"
                  disabled={busy}
                  onClick={generate}
                >
                  <RefreshCw size={18} />
                  {busy
                    ? 'Генеруємо...'
                    : plan
                      ? 'Згенерувати інше меню'
                      : 'Згенерувати меню'}
                </button>
              </div>

              {!meals.length ? (
                <div className="empty big-empty">
                  <h3>Меню поки немає</h3>
                  <p>Вибери дату та згенеруй меню.</p>
                </div>
              ) : (
                <>
                  <div className="calorie-banner">
                    <div>
                      <small>Калорійність меню</small>
                      <strong>
                        {fmt(totals.calories)}
                        <span>
                          {' '}/ {profile.nutrition.target} ккал
                        </span>
                      </strong>
                    </div>

                    <div className="macro-row">
                      <span>
                        Білки <b>{fmt(totals.protein)} г</b>
                      </span>
                      <span>
                        Жири <b>{fmt(totals.fat)} г</b>
                      </span>
                      <span>
                        Вуглеводи <b>{fmt(totals.carbs)} г</b>
                      </span>
                    </div>
                  </div>

                  <div className="meal-grid">
                    {meals.map((meal) => (
                      <RecipeCard
                        key={meal.category}
                        recipe={meal.recipe}
                        category={meal.category}
                        servings={meal.servings}
                        onClick={() =>
                          setSelected({
                            ...meal.recipe,
                            servings: meal.servings
                          })
                        }
                      />
                    ))}
                  </div>

                  <div className="note">
                    <CheckCircle2 size={18} />
                    Порції розраховані орієнтовно.
                    Калорійність залежить від продуктів.
                  </div>
                </>
              )}
            </>
          )}

          {tab === 'recipes' && (
            <>
              <PageHead
                title="Бібліотека рецептів"
                description="Перелік страв із рецептурою та харчовою цінністю."
              />

              <div className="filters">
                {['Усі', ...categories].map((item) => (
                  <button
                    key={item}
                    className={
                      category === item
                        ? 'filter active'
                        : 'filter'
                    }
                    onClick={() => setCategory(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>

              <div className="meal-grid">
                {recipes
                  .filter(
                    (recipe) =>
                      category === 'Усі' ||
                      recipe.category === category
                  )
                  .map((recipe) => (
                    <RecipeCard
                      key={recipe.id}
                      recipe={recipe}
                      category={recipe.category}
                      servings={1}
                      onClick={() =>
                        setSelected({
                          ...recipe,
                          servings: 1
                        })
                      }
                    />
                  ))}
              </div>
            </>
          )}

          {tab === 'progress' && (
            <>
              <PageHead
                title="Мій прогрес"
                description="Записуй вагу та об’єми тіла, щоб порівнювати результати."
              />

              <section className="panel measurements-form">
                <h3>Додати заміри</h3>
                <p className="muted">
                  Вимірювання бажано проводити раз на тиждень
                  в однакових умовах.
                </p>

                <form
                  className="form-grid"
                  onSubmit={addMeasurement}
                >
                  <label className="full">
                    Дата
                    <input
                      required
                      type="date"
                      max={today()}
                      value={measurement.measured_on}
                      onChange={(e) =>
                        setMeasurement({
                          ...measurement,
                          measured_on: e.target.value
                        })
                      }
                    />
                  </label>

                  {[
                    ['weight', 'Вага, кг'],
                    ['waist', 'Талія, см'],
                    ['hips', 'Стегна, см'],
                    ['chest', 'Груди, см']
                  ].map(([key, label]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="number"
                        min="30"
                        max={key === 'weight' ? 350 : 250}
                        step="0.1"
                        required={key === 'weight'}
                        placeholder="Наприклад, 65.5"
                        value={measurement[key]}
                        onChange={(e) =>
                          setMeasurement({
                            ...measurement,
                            [key]: e.target.value
                          })
                        }
                      />
                    </label>
                  ))}

                  <button
                    disabled={busy}
                    type="submit"
                    className="primary full"
                  >
                    <Plus size={18} />
                    Зберегти заміри
                  </button>
                </form>
              </section>

              <section className="panel table-panel">
                <div className="panel-heading">
                  <h3>Історія замірів</h3>
                  <span className="muted">
                    Записів: {measurements.length}
                  </span>
                </div>

                {measurements.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Дата</th>
                          <th>Вага</th>
                          <th>Талія</th>
                          <th>Стегна</th>
                          <th>Груди</th>
                          <th></th>
                        </tr>
                      </thead>

                      <tbody>
                        {[...measurements]
                          .reverse()
                          .map((item) => (
                            <tr key={item.id}>
                              <td>
                                {dateLabel(item.measured_on)}
                              </td>
                              <td>{item.weight} кг</td>
                              <td>{item.waist ?? '—'}</td>
                              <td>{item.hips ?? '—'}</td>
                              <td>{item.chest ?? '—'}</td>
                              <td>
                                <button
                                  className="icon-button"
                                  title="Видалити"
                                  onClick={() =>
                                    deleteMeasurement(item.id)
                                  }
                                >
                                  <Trash2 size={17} />
                                </button>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted">
                    Записів поки немає.
                  </p>
                )}
              </section>
            </>
          )}

          {tab === 'profile' && (
            <>
              <PageHead
                title="Мій профіль"
                description="Дані для розрахунку добової норми."
              />

              <div className="profile-panel panel">
                <div className="profile-avatar">
                  {profile.name[0]?.toUpperCase()}
                </div>

                <h2>{profile.name}</h2>

                <p className="muted">
                  Мета: {
                    goals.find(
                      (goal) => goal.value === profile.goal
                    )?.label
                  }
                </p>

                <div className="profile-facts">
                  {[
                    [
                      'Стать',
                      profile.sex === 'female'
                        ? 'Жіноча'
                        : 'Чоловіча'
                    ],
                    ['Вік', profile.age + ' років'],
                    ['Зріст', profile.height + ' см'],
                    ['Поточна вага', profile.weight + ' кг'],
                    [
                      'Активність',
                      activities.find(
                        (item) =>
                          item.value === num(profile.activity)
                      )?.label
                    ],
                    [
                      'Основний обмін (BMR)',
                      profile.nutrition.bmr + ' ккал'
                    ],
                    [
                      'Підтримка ваги (TDEE)',
                      profile.nutrition.tdee + ' ккал'
                    ],
                    [
                      'Цільова калорійність',
                      profile.nutrition.target + ' ккал'
                    ]
                  ].map(([key, value]) => (
                    <div key={key}>
                      <span>{key}</span>
                      <b>{value}</b>
                    </div>
                  ))}
                </div>

                <button
                  className="primary"
                  onClick={() => setEditing(true)}
                >
                  Редагувати профіль
                  <ArrowRight size={18} />
                </button>
                <button className="delete-profile" disabled={busy} onClick={deleteProfile}><Trash2 size={18}/> Видалити профіль</button>
                <button className="text-button" disabled={busy} onClick={logout}>Вийти з облікового запису</button>
              </div>
            </>
          )}
        </main>
      </div>

      {selected && (
        <div
          className="modal-backdrop"
          onClick={() => setSelected(null)}
        >
          <div
            className="modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setSelected(null)}
            >
              <X />
            </button>

            <img
              className="modal-image"
              src={selected.image}
              alt={selected.name}
            />

            <div className="modal-body">
              <span className="eyebrow">
                {selected.category}
              </span>

              <h2>{selected.name}</h2>

              <p className="muted">
                Інгредієнти та спосіб приготування для{' '}
                {selected.servings} порц.
              </p>

              <div className="recipe-macros">
                <b>
                  <Flame size={17} />
                  {fmt(
                    selected.calories * selected.servings
                  )} ккал
                </b>
                <span>
                  Б {fmt(
                    selected.protein * selected.servings
                  )} г
                </span>
                <span>
                  Ж {fmt(
                    selected.fat * selected.servings
                  )} г
                </span>
                <span>
                  В {fmt(
                    selected.carbs * selected.servings
                  )} г
                </span>
              </div>

              <h3>Інгредієнти</h3>

              <div className="ingredients">
                {selected.ingredients.map((item, index) => (
                  <div key={index}>
                    <span>{item.name}</span>
                    <b>
                      {+(
                        num(item.amount) * selected.servings
                      ).toFixed(1)} {item.unit}
                    </b>
                  </div>
                ))}
              </div>

              <h3>Приготування</h3>

              <ol className="steps">
                {selected.steps.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="toast error">{error}</div>
      )}

      {notice && (
        <div
          className="toast success"
          onClick={() => setNotice('')}
        >
          {notice}
          <X size={15} />
        </div>
      )}
    </div>
  );
}

function PageHead({ title, description }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
  );
}

function Stat({ icon, color, label, value, unit }) {
  return (
    <div className="stat-card">
      <div className={'stat-icon ' + color}>
        {icon}
      </div>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        <span>{unit}</span>
      </div>
    </div>
  );
}

function RecipeCard({
  recipe,
  category,
  servings,
  onClick
}) {
  return (
    <button
      className="recipe-card"
      onClick={onClick}
    >
      <div className="recipe-photo">
        <img
          loading="lazy"
          src={recipe.image}
          alt={recipe.name}
        />
        <span>{category}</span>
      </div>

      <div className="recipe-info">
        <h3>{recipe.name}</h3>

        <div className="recipe-meta">
          <span>
            <Flame size={15} />
            {fmt(recipe.calories * servings)} ккал
          </span>
          <span>
            <Dumbbell size={15} />
            {fmt(recipe.protein * servings)} г білка
          </span>
        </div>

        <div className="recipe-footer">
          <span>{servings} порц.</span>
          <span>
            Дивитися рецепт
            <ArrowRight size={15} />
          </span>
        </div>
      </div>
    </button>
  );
}

export default App;

