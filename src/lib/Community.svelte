<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { ArrowLeft, Check, ChevronRight, Pencil, Search, UserPlus, Users } from "lucide-svelte";
  import { discoverPeople, getProfile, listAppwriteMeals, listConnections, setFollowing } from "./appwrite";
  import { translate, type Language } from "./i18n";
  import type { Connections } from "./social";
  import type { Meal, UserProfile } from "./types";

  let {
    viewerId, profileId, ownProfile, photo, language, meals, mealsLoading,
    onprofile, onrecipes, onphoto, onfollowingchange, photoBusy, recipeGrid,
  }: {
    viewerId: string;
    profileId: string | null;
    ownProfile: UserProfile | null;
    photo: string;
    language: Language;
    meals: Meal[];
    mealsLoading: boolean;
    onprofile: (id: string | null) => void;
    onrecipes: (ownerId: string, recipes: Meal[]) => void;
    onfollowingchange: (people: UserProfile[]) => void;
    onphoto: (event: Event) => void;
    photoBusy: boolean;
    recipeGrid: Snippet<[Meal[]]>;
  } = $props();

  type Tab = "discover" | "following" | "followers";
  const tabs: Tab[] = ["discover", "following", "followers"];
  const counts: (keyof Connections)[] = ["followers", "following"];
  let tab = $state<Tab>("discover");
  let search = $state("");
  let results = $state<UserProfile[]>([]);
  let searching = $state(false);
  let searchFailed = $state(false);
  let connections = $state<Connections>();
  let connectionsFailed = $state(false);
  let pending = $state<string[]>([]);
  let followFailed = $state(false);
  let profile = $state<UserProfile>();
  let profileFailed = $state(false);
  let retry = $state(0);
  let connectionRequest = 0;
  const own = $derived(profileId === viewerId);
  const following = $derived(new Set(connections?.following.map((person) => person.id)));
  const followers = $derived(new Set(connections?.followers.map((person) => person.id)));
  const people = $derived(tab === "discover" ? results : connections?.[tab] ?? []);
  const recipes = $derived(meals.filter((meal) =>
    meal.ownerId === profileId && (own || meal.isPrivate === false && !meal.id.startsWith("local-"))
  ).sort((a, b) => b.date.localeCompare(a.date)));
  const recent = $derived(meals.filter((meal) =>
    meal.ownerId && following.has(meal.ownerId) && meal.isPrivate === false && !meal.id.startsWith("local-")
  ).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6));

  function t(key: string, variables: Record<string, string | number> = {}) {
    return translate(language, key, variables);
  }

  function initials(person: UserProfile) {
    return (person.displayName.trim() || person.username).split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  }

  $effect(() => {
    retry;
    const id = viewerId;
    const refresh = async () => {
      if (document.hidden || pending.length) return;
      const request = ++connectionRequest;
      connectionsFailed = false;
      try {
        const value = await listConnections(id);
        if (request === connectionRequest) {
          connections = value;
          onfollowingchange(value.following);
        }
      } catch {
        if (request === connectionRequest) connectionsFailed = true;
      }
    };
    void untrack(refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      connectionRequest++;
      document.removeEventListener("visibilitychange", refresh);
    };
  });

  $effect(() => {
    if (profileId || tab !== "discover") return;
    retry;
    const query = search.trim();
    const id = viewerId;
    searching = true;
    searchFailed = false;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const matches = await discoverPeople(id, query);
        if (active) results = matches;
      } catch {
        if (active) searchFailed = true;
      } finally {
        if (active) searching = false;
      }
    }, query ? 250 : 0);
    return () => { active = false; clearTimeout(timer); };
  });

  $effect(() => {
    retry;
    const id = profileId;
    profile = undefined;
    profileFailed = false;
    followFailed = false;
    if (!id) return;
    if (own && ownProfile) {
      profile = ownProfile;
      return;
    }
    let active = true;
    Promise.all([getProfile(id), own ? [] : listAppwriteMeals(viewerId, [], id)])
      .then(([person, dishes]) => {
        if (!active) return;
        if (id !== viewerId) onrecipes(id, dishes);
        profile = person;
      }).catch(() => { if (active) profileFailed = true; });
    return () => { active = false; };
  });

  async function toggleFollow(person: UserProfile) {
    if (!connections || pending.includes(person.id) || person.id === viewerId) return;
    connectionRequest++;
    pending.push(person.id);
    followFailed = false;
    try {
      const result = await setFollowing(person.id, !following.has(person.id));
      const others = connections.following.filter((item) => item.id !== person.id);
      connections.following = result.following ? [person, ...others] : others;
      onfollowingchange(connections.following);
    } catch {
      followFailed = true;
    } finally {
      pending = pending.filter((id) => id !== person.id);
    }
  }

  function showList(next: Tab) {
    tab = next;
    followFailed = false;
    onprofile(null);
  }
</script>

{#snippet followButton(person: UserProfile)}
  {@const connected = following.has(person.id)}
  <button
    class="follow" class:connected
    aria-label={t(connected ? "unfollowPerson" : "followPerson", { name: person.username })}
    title={t(connected ? "unfollowPerson" : "followPerson", { name: person.username })}
    disabled={!connections || pending.includes(person.id)}
    aria-busy={pending.includes(person.id)}
    onclick={() => toggleFollow(person)}
  >
    {#if connected}<Check size={15} />{:else}<UserPlus size={15} />{/if}
    {t(connected ? "following" : followers.has(person.id) ? "followBack" : "follow")}
  </button>
{/snippet}

{#snippet failure(message: string)}
  <div class="notice" role="alert">
    {t(message)}
    <button class="link" onclick={() => retry++}>{t("retrySocial")}</button>
  </div>
{/snippet}

<section class="community" aria-label={t("community")}>
  {#if profileId}
    <button class="link back" onclick={() => showList(tab)}><ArrowLeft size={16} />{t("community")}</button>
    {#if profileFailed}
      {@render failure("profileUnavailable")}
    {:else if profile}
      <header class="identity">
        <span class="avatar large profile-photo" class:editable={own}>
          {#if own && photo}<img src={photo} alt="" />{:else}{initials(profile)}{/if}
          {#if own}
            <label class="photo-edit" aria-label={t("changeProfilePhoto")} title={t("changeProfilePhoto")}>
              <Pencil size={14} />
              <input type="file" accept="image/*" onchange={onphoto} disabled={photoBusy} />
            </label>
          {/if}
        </span>
        <div class="bio">
          <h1>{profile.displayName || profile.username}</h1>
          <span>@{profile.username}</span>
          {#if !own && followers.has(profile.id)}<small>{t("followsYou")}</small>{/if}
        </div>
        {#if own}
          <div class="counts">
            {#each counts as key}
              <button onclick={() => showList(key)}>
                <strong>{connections?.[key].length ?? "–"}</strong>{t(key)}
              </button>
            {/each}
          </div>
        {:else}
          {@render followButton(profile)}
        {/if}
      </header>
    {:else}
      <p class="notice" role="status">{t("loadingPeople")}</p>
    {/if}
  {:else}
    <h1>{t("community")}</h1>
    <div class="tabs">
      {#each tabs as key}
        <button aria-pressed={tab === key} onclick={() => showList(key)}>
          {t(key)}{#if key !== "discover" && connections}<span>{connections[key].length}</span>{/if}
        </button>
      {/each}
    </div>
    {#if tab === "discover"}
      <label class="lookup">
        <Search size={18} />
        <input bind:value={search} type="search" autocapitalize="none" spellcheck="false"
          aria-label={t("searchPeople")} placeholder={t("searchPeople")} maxlength="100" />
      </label>
    {/if}
  {/if}

  {#if connectionsFailed}{@render failure("connectionsUnavailable")}{/if}
  {#if followFailed}<p class="notice" role="alert">{t("followFailed")}</p>{/if}

  {#if profileId && profile}
    <h2>{t(own ? "myMeals" : "dishesYouCanSee")} <span>{recipes.length}</span></h2>
    {#if mealsLoading && own && !recipes.length}
      <p class="notice" role="status">{t("loadingMeals")}</p>
    {:else if recipes.length}
      {@render recipeGrid(recipes)}
    {:else}
      <p class="notice">{t(own ? "noMeals" : "noSharedRecipes")}</p>
    {/if}
  {:else if !profileId}
    {#if tab === "discover" && searchFailed}
      {@render failure("peopleUnavailable")}
    {:else if tab === "discover" ? searching : !connections && !connectionsFailed}
      <p class="notice" role="status">{t("loadingPeople")}</p>
    {:else if people.length}
      <ul>
        {#each people as person (person.id)}
          <li>
            <button class="person" onclick={() => onprofile(person.id)}>
              <span class="avatar">{initials(person)}</span>
              <span class="bio">
                <strong>{person.displayName || person.username}</strong>
                <span>@{person.username}</span>
              </span>
              <ChevronRight size={15} />
            </button>
            {@render followButton(person)}
          </li>
        {/each}
      </ul>
      {#if tab === "following" && recent.length}
        <h2>{t("recentMeals")}</h2>
        {@render recipeGrid(recent)}
      {/if}
    {:else if tab === "discover" || connections}
      <div class="notice" role="status">
        <Users size={24} />
        {t(tab === "discover" ? "noPeople" : tab === "followers" ? "noFollowers" : "noFollowing")}
        {#if tab !== "discover"}<button class="link" onclick={() => showList("discover")}>{t("discover")}</button>{/if}
      </div>
    {/if}
  {/if}
</section>

<style>
  .community {
    --paper: #fffefa;
    --edge: #e3e5dc;
    --muted: #64746a;
    --accent: #21673f;
    --soft: #dff2e3;
    --ink: #223b2c;
    color: var(--ink);
  }
  h1, h2 {
    margin: 0;
    font: 400 clamp(32px, 3.5vw, 43px)/1.1 "DM Serif Display", Georgia, serif;
    letter-spacing: -0.035em;
  }
  h2 { margin: 28px 0 16px; font-size: 25px; }
  button { background: transparent; padding: 0; border: 0; color: inherit; }
  .link, .follow, .tabs button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 38px;
    color: var(--accent);
    font-weight: 700;
    font-size: 13px;
  }
  .back { margin: 0 0 12px; }
  .tabs { display: flex; gap: 24px; margin: 18px 0 20px; border-bottom: 1px solid var(--edge); }
  .tabs button { min-height: 46px; color: var(--muted); border-bottom: 2px solid transparent; }
  .tabs button[aria-pressed=true] { border-color: var(--accent); color: var(--accent); }
  .tabs span, h2 span, small {
    display: inline-block;
    font: 600 11px/1.5 "DM Sans", sans-serif;
    letter-spacing: 0;
    border-radius: 20px;
    background: var(--soft);
    color: var(--accent);
    padding: 1px 7px;
    vertical-align: middle;
  }
  .lookup, .identity, li {
    display: flex;
    align-items: center;
    background: var(--paper);
    border: 1px solid var(--edge);
    border-radius: 14px;
    gap: 12px;
  }
  .lookup {
    max-width: 520px;
    margin-bottom: 22px;
    padding: 0 16px;
    color: var(--muted);
  }
  .lookup:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--soft); }
  .lookup input:focus-visible { outline: none; }
  input {
    min-width: 0;
    flex: 1;
    height: 46px;
    background: transparent;
    border: 0;
    outline: none;
    color: var(--ink);
    font-size: 14px;
  }
  input::placeholder { color: var(--muted); }
  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 335px), 1fr));
    gap: 12px;
    padding: 0;
    margin: 0;
    list-style: none;
  }
  li { padding: 14px; }
  .person {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 11px;
    text-align: left;
    min-width: 0;
    min-height: 46px;
    color: var(--muted);
  }
  .avatar {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 42px;
    height: 42px;
    border-radius: 14px;
    background: var(--soft);
    color: var(--accent);
    font-weight: 700;
    font-size: 14px;
    overflow: hidden;
  }
  .bio { min-width: 0; flex: 1; font-size: 13px; color: var(--muted); }
  .bio strong, .bio > span { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .bio strong { font-size: 15px; color: var(--ink); margin-bottom: 3px; }
  .person:hover strong, .link:hover, .counts button:hover { text-decoration: underline; }
  .follow {
    padding: 0 14px;
    background: #287344;
    color: white;
    border-radius: 10px;
    font-size: 12px;
  }
  .follow:disabled { opacity: 0.6; cursor: not-allowed; }
  .follow[aria-busy=true] { cursor: progress; }
  .follow.connected { color: var(--accent); background: var(--soft); }
  .follow:hover { filter: brightness(0.94); }
  .identity { padding: 24px; gap: 18px; }
  .avatar.large { width: 72px; height: 72px; border-radius: 23px; font-size: 24px; }
  .profile-photo { position: relative; overflow: visible; }
  .profile-photo > img { border-radius: inherit; }
  .photo-edit {
    position: absolute;
    right: -5px;
    bottom: -5px;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 2px solid var(--paper);
    border-radius: 50%;
    background: #287344;
    color: #fff;
    cursor: pointer;
    box-shadow: 0 2px 8px #0002;
  }
  .photo-edit input { display: none; }
  img { width: 100%; height: 100%; object-fit: cover; }
  .bio h1 { font-size: clamp(24px, 3vw, 34px); color: var(--ink); overflow-wrap: anywhere; margin-bottom: 5px; }
  small { margin-top: 6px; }
  .counts { display: flex; gap: 20px; }
  .counts button { color: var(--muted); min-height: 44px; font-size: 13px; }
  .counts strong { display: block; color: var(--ink); font-size: 19px; }
  .notice { display: grid; justify-items: center; gap: 10px; text-align: center; padding: 32px 0; color: var(--muted); font-size: 14px; }
  @media (max-width: 600px) {
    .tabs { gap: 0; justify-content: space-between; }
    .tabs button { gap: 4px; font-size: 12px; }
    .tabs span { padding: 1px 5px; }
    .identity { flex-wrap: wrap; padding: 16px; gap: 14px; }
    .identity .follow, .counts { width: 100%; min-height: 44px; }
    .counts { justify-content: space-evenly; }
    .avatar.large { width: 58px; height: 58px; border-radius: 18px; }
    .photo-edit { width: 28px; height: 28px; }
    .person, li { gap: 8px; }
    li { padding: 10px; }
    .follow { padding: 0 10px; min-height: 42px; }
  }
  @media (prefers-color-scheme: dark) {
    .community {
      --paper: #1a2720;
      --edge: #304337;
      --muted: #abc0b1;
      --accent: #91dea8;
      --soft: #274836;
      --ink: #edf3ee;
    }
  }
</style>
