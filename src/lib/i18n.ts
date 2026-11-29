export type Language = "en" | "de";

export const translations: Record<Language, Record<string, string>> = {
  en: {
    pageTitle: "RateMyPlate — Meal ratings",
    appDescription:
      "Keep track of meals, recipes and ratings with your private groups.",
    mainNavigation: "Main navigation",
    mealDetails: "Meal details",
    brandSubtitle: "meal ratings",
    openingTable: "Opening your table…",
    checkingSession: "Checking your Appwrite session.",
    placeForGoodStuff: "MEAL JOURNAL",
    keepGoodStuff: "Track your meals",
    onTheTable: "and group ratings.",
    authVisualCopy:
      "Log meals, collect ratings, and keep private dinners organized.",
    privateToTable: "Private to your table",
    welcomeBack: "Sign in",
    comeOnIn: "Welcome back",
    setYourTable: "Create your account",
    authLoginCopy:
      "Sign in to see the meals and ratings your groups have shared.",
    authSignupCopy: "Create your account to start a shared meal journal.",
    yourName: "Your name",
    username: "Username",
    usernamePlaceholder: "e.g. maya.chen",
    email: "Email",
    emailPlaceholder: "you@example.com",
    password: "Password",
    namePlaceholder: "e.g. Maya Chen",
    passwordPlaceholder: "At least 8 characters",
    opening: "Opening your table…",
    signIn: "Sign in",
    createAccount: "Create account",
    newToTableTalk: "New to RateMyPlate? Create an account",
    alreadyAccount: "Already have an account? Sign in",
    closeMenu: "Close menu",
    openMenu: "Open menu",
    yourKitchen: "Workspace",
    overview: "Overview",
    myMeals: "My meals",
    topRated: "Top rated",
    circles: "Groups",
    newCircle: "New group",
    appwriteConnected: "Appwrite {environment} connected",
    environmentProduction: "production",
    environmentDevelopment: "development",
    finishAppwrite: "Finish Appwrite setup",
    localPreview: "Local preview mode",
    signOut: "Sign out",
    settings: "Settings",
    kitchen: "RateMyPlate",
    searchTable: "Search dishes",
    openSearch: "Open search",
    closeSearch: "Close search",
    notifications: "Notifications",
    goodEvening: "Good evening, {name}.",
    overviewDescription: "A summary of your recent meals and ratings.",
    topRatedHeading: "Top-rated meals",
    topRatedDescription: "Meals ranked by their average rating.",
    mealsHeading: "Your meal archive",
    mealsDescription: "Browse logged meals, recipes and ratings.",
    logMeal: "Log a meal",
    yourTableSeason: "Your activity",
    sharedMemories: "{count} meals and ratings shared with your groups.",
    browseAllMeals: "Browse all meals",
    mealsLogged: "Meals logged",
    thisYear: "this year",
    tableAverage: "Group average",
    acrossRatings: "across {count} ratings",
    dinnersTogether: "Meal groups",
    activeCircles: "active groups",
    yourArchive: "Your archive",
    recentTable: "Recent meals",
    viewArchive: "View archive",
    mostLoved: "Highest rated",
    topOfTable: "Top meals",
    tableRatings: "{count} ratings",
    rateValue: "Rate {value} stars",
    tableOnRoll: "New ratings are coming in",
    bringSomeone: "Invite someone to a group",
    inviteCopy: "Create a private group and invite people by username.",
    inviteCircle: "Invite your group",
    byDate: "By date",
    byRating: "By rating",
    filter: "Filter",
    filterByCircle: "Group",
    filterByYear: "Year",
    allCircles: "All groups",
    allYears: "All years",
    apply: "Apply",
    memories: "{count} meals",
    memory: "{count} meal",
    meals: "{count} meals",
    meal: "{count} meal",
    noMeals: "No meals found",
    noMealsCopy: "Try a different search or log something new.",
    allTimeFavorites: "All-time favorites",
    rankedByAverage: "Ranked by your table’s average rating",
    averageAcrossMeals: "average across {count} meals",
    loggedDate: "logged {date}",
    voices: "{count} voices",
    sharedBy: "Shared by {name}",
    moreOptions: "More options",
    saveMeal: "Save meal",
    savingMeal: "Saving…",
    optimizingImage: "Optimizing image…",
    mealSaved: "Meal saved",
    mealNote: "Meal note",
    recipe: "Recipe",
    dietaryTags: "Dietary tags",
    dietaryVegetarian: "Vegetarian",
    dietaryVegan: "Vegan",
    dietaryGlutenFree: "Gluten-free",
    dietaryDairyFree: "Dairy-free",
    dietaryNutFree: "Nut-free",
    dietaryPescatarian: "Pescatarian",
    dietaryHalal: "Halal",
    dietaryKosher: "Kosher",
    dietaryKeto: "Keto",
    dietaryLowCarb: "Low-carb",
    dietaryInfo:
      "Tags are supplied by you and are not allergen or dietary advice.",
    editMeal: "Edit meal",
    saveMealChanges: "Save changes",
    mealUpdated: "Meal updated",
    cannotEditMeal: "You can only edit your own meals",
    cannotDeleteMeal: "You can only delete your own meals",
    mealPermissionMigrationFailed: "Could not prepare your meal permissions",
    yourRating: "Your rating",
    howDidItLand: "How did it land?",
    saveStarRating: "Save {count} star rating",
    chooseRating: "Choose a rating",
    ratedByTable: "Rated by group members",
    people: "{count} people",
    you: "you",
    deleteMeal: "Delete meal",
    confirmDeleteMeal: "Delete this meal from your table?",
    newMemory: "New meal",
    newMemoryNote: "No note added.",
    whatDidYouMake: "What did you make?",
    newMemoryCopy: "Add details about the meal.",
    dishName: "Dish name",
    dishNamePlaceholder: "e.g. lemon ricotta pasta",
    date: "Date",
    whichCircle: "Which group?",
    optional: "optional",
    recipePlaceholder: "Paste a recipe link or name",
    recipeSource: "Recipe source / link",
    basePortions: "Base portions",
    ingredientCategories: "Ingredient categories",
    ingredientCategoriesHint:
      "Make your own, such as wet, dry, sauce, or garnish.",
    addCategory: "Add a category",
    ingredients: "Ingredients",
    addIngredient: "Add ingredient",
    ingredientName: "Ingredient name",
    ingredientNamePlaceholder: "e.g. flour",
    ingredientAmount: "Ingredient amount",
    ingredientUnit: "Ingredient unit",
    ingredientUnitPlaceholder: "g, ml, pinch, handful, package…",
    unitTeaspoon: "tsp",
    unitTeaspoonPlural: "tsp",
    unitTablespoon: "tbsp",
    unitTablespoonPlural: "tbsp",
    unitCup: "cup",
    unitCupPlural: "cups",
    unitPinch: "pinch",
    unitPinchPlural: "pinches",
    unitHandful: "handful",
    unitHandfulPlural: "handfuls",
    unitPackage: "package",
    unitPackagePlural: "packages",
    unitPiece: "piece",
    unitPiecePlural: "pieces",
    ingredientCategory: "Ingredient category",
    otherCategory: "Other",
    removeCategory: "Remove {category}",
    instructions: "Instructions",
    addStep: "Add step",
    describeStep: "Describe this step…",
    insertLinkedAmount: "Insert linked amount:",
    servings: "Servings",
    metric: "Metric",
    imperial: "Imperial",
    openRecipeSource: "Open recipe source",
    method: "Method",
    notePlaceholder: "What made this dinner worth remembering?",
    addPhoto: "Add a photo",
    swapPhoto: "Swap the table photo",
    fileHelp: "Images up to 10 MB · saved as optimized JPG",
    sharedWithCircle: "Shared with your group",
    noGroupMeal: "Not assigned to a group",
    addToTable: "Add to table",
    closeDialog: "Close dialog",
    manageCircle: "Manage group",
    circleName: "Group name",
    circleColor: "Group color",
    createCircle: "Create group",
    saveCircle: "Save group",
    deleteCircle: "Delete group",
    confirmDeleteCircle: "Delete “{name}”? Its meals will have no group.",
    unsorted: "No group",
    noGroup: "No group",
    circleCreated: "Group created",
    circleUpdated: "Group updated",
    circleDeleted: "Group deleted",
    groupCleanupFailed:
      "The group was deleted, but its invitation team could not be removed",
    cannotDeleteCircle: "Could not delete that group",
    cannotManageGroup: "You can only manage groups you own.",
    groupAdminRequired: "Only the group admin can do that.",
    groupMemberNotFound: "That group member could not be found.",
    groupAdminProtected: "The group admin cannot be removed.",
    usernameNotFound: "No RateMyPlate user was found for @{username}.",
    alreadyGroupMember: "You are already a member of this group.",
    groupSharingUnavailable: "Group sharing is not configured yet.",
    inviteNotificationsUnavailable: "Group invitations are not configured yet.",
    halfStarSyncUnavailable:
      "Half-star ratings cannot sync until the optional valueHalf column is added to the Appwrite Ratings table.",
    accessDenied: "You do not have permission to do that.",
    appwriteSetupFailed:
      "Appwrite is not fully configured. Please contact the administrator.",
    appwriteFailure: "The Appwrite request failed. Please try again.",
    sessionStartFailed: "We could not start your session. Please try again.",
    authFailed: "That email or password did not work.",
    signInRequired: "Sign in to continue.",
    unexpectedError: "Something went wrong. Please try again.",
    noNotifications: "No new notifications",
    mealAdded: "Meal added to the table",
    mealDeleted: "Meal removed from the table",
    ratingSaved: "Your rating is on the table",
    savedLocally: "Saved on this device. Appwrite sync is unavailable.",
    ratingSavedLocally: "Rating saved locally",
    couldNotLoad: "Could not load your table yet",
    language: "Language",
    tableGuest: "Table guest",
    switchToGerman: "Deutsch",
    switchToEnglish: "English",
    changeProfilePhoto: "Change profile photo",
    profileUpdated: "Profile photo updated",
    profileUpdateFailed: "Could not update profile photo",
    imageRequired: "Choose an image first.",
    imageProcessingFailed:
      "The image could not be processed. Please choose another image.",
    inviteEmail: "Invite by email",
    inviteUsername: "Invite by username",
    inviteSent: "Invitation sent",
    groupMembers: "Group members",
    groupAdmin: "Admin",
    removeMember: "Remove",
    memberRemoved: "Member removed",
    memberRemoveFailed: "Could not remove this member",
    membersLoadFailed: "Could not load group members",
    membersLoading: "No members found",
    invitePending: "invite pending",
    noUsernameMatches: "No matching usernames found",
    profilesUnavailable:
      "User suggestions are unavailable. Check profile table permissions.",
    reviewOptional: "Review (optional)",
    reviewPlaceholder: "What did you think of this dish?",
    markAllRead: "Mark all read",
    groupInviteNotification: "{sender} invited you to {group}",
    notificationRead: "Read",
    notificationUnread: "New",
    removeSavedMeal: "Remove from saved meals",
  },
  de: {
    pageTitle: "RateMyPlate — Gerichte bewerten",
    appDescription:
      "Verwalte Gerichte, Rezepte und Bewertungen in deinen privaten Gruppen.",
    mainNavigation: "Hauptnavigation",
    mealDetails: "Details zum Gericht",
    brandSubtitle: "Gerichte bewerten",
    openingTable: "Dein Tisch wird geöffnet…",
    checkingSession: "Appwrite-Sitzung wird geprüft.",
    placeForGoodStuff: "ESSENSPROTOKOLL",
    keepGoodStuff: "Gerichte und",
    onTheTable: "Bewertungen verwalten.",
    authVisualCopy:
      "Speichere Gerichte, sammle Bewertungen und organisiere private Essensrunden.",
    privateToTable: "Privat für deinen Tisch",
    welcomeBack: "Anmelden",
    comeOnIn: "Willkommen zurück",
    setYourTable: "Konto erstellen",
    authLoginCopy:
      "Melde dich an, um die Gerichte und Bewertungen deiner Gruppen zu sehen.",
    authSignupCopy:
      "Erstelle dein Konto und starte ein gemeinsames Essensjournal.",
    yourName: "Dein Name",
    username: "Benutzername",
    usernamePlaceholder: "z. B. maya.chen",
    email: "E-Mail",
    emailPlaceholder: "du@beispiel.de",
    password: "Passwort",
    namePlaceholder: "z. B. Maya Chen",
    passwordPlaceholder: "Mindestens 8 Zeichen",
    opening: "Dein Tisch wird geöffnet…",
    signIn: "Anmelden",
    createAccount: "Konto erstellen",
    newToTableTalk: "Neu bei RateMyPlate? Konto erstellen",
    alreadyAccount: "Schon dabei? Anmelden",
    closeMenu: "Menü schließen",
    openMenu: "Menü öffnen",
    yourKitchen: "Arbeitsbereich",
    overview: "Übersicht",
    myMeals: "Meine Gerichte",
    topRated: "Am besten bewertet",
    circles: "Gruppen",
    newCircle: "Neue Gruppe",
    appwriteConnected: "Appwrite-{environment} verbunden",
    environmentProduction: "Produktion",
    environmentDevelopment: "Entwicklung",
    finishAppwrite: "Appwrite-Einrichtung abschließen",
    localPreview: "Lokale Vorschau",
    signOut: "Abmelden",
    settings: "Einstellungen",
    kitchen: "RateMyPlate",
    searchTable: "Gericht suchen",
    openSearch: "Suche öffnen",
    closeSearch: "Suche schließen",
    notifications: "Benachrichtigungen",
    goodEvening: "Guten Abend, {name}.",
    overviewDescription:
      "Eine Übersicht deiner letzten Gerichte und Bewertungen.",
    topRatedHeading: "Am besten bewertete Gerichte",
    topRatedDescription: "Gerichte sortiert nach ihrer Durchschnittsbewertung.",
    mealsHeading: "Dein Essensarchiv",
    mealsDescription:
      "Stöbere durch gespeicherte Gerichte, Rezepte und Bewertungen.",
    logMeal: "Gericht eintragen",
    yourTableSeason: "Deine Aktivität",
    sharedMemories:
      "{count} Gerichte und Bewertungen, geteilt mit deinen Gruppen.",
    browseAllMeals: "Alle Gerichte ansehen",
    mealsLogged: "Gerichte eingetragen",
    thisYear: "dieses Jahr",
    tableAverage: "Durchschnittsbewertung",
    acrossRatings: "aus {count} Bewertungen",
    dinnersTogether: "Essensgruppen",
    activeCircles: "aktive Gruppen",
    yourArchive: "Dein Archiv",
    recentTable: "Zuletzt eingetragene Gerichte",
    viewArchive: "Archiv ansehen",
    mostLoved: "Am besten bewertet",
    topOfTable: "Top-Gerichte",
    tableRatings: "{count} Bewertungen",
    rateValue: "{value} Sterne bewerten",
    tableOnRoll: "Neue Bewertungen treffen ein",
    bringSomeone: "Jemanden in eine Gruppe einladen",
    inviteCopy:
      "Erstelle eine private Gruppe und lade Personen per Benutzernamen ein.",
    inviteCircle: "Gruppe einladen",
    byDate: "Nach Datum",
    byRating: "Nach Bewertung",
    filter: "Filtern",
    filterByCircle: "Gruppe",
    filterByYear: "Jahr",
    allCircles: "Alle Gruppen",
    allYears: "Alle Jahre",
    apply: "Anwenden",
    memories: "{count} Gerichte",
    memory: "{count} Gericht",
    meals: "{count} Gerichte",
    meal: "{count} Gericht",
    noMeals: "Keine Gerichte gefunden",
    noMealsCopy: "Versuche eine andere Suche oder trage etwas Neues ein.",
    allTimeFavorites: "Beliebteste Gerichte",
    rankedByAverage: "Sortiert nach dem Durchschnitt deines Tisches",
    averageAcrossMeals: "Durchschnitt aus {count} Gerichten",
    loggedDate: "eingetragen am {date}",
    voices: "{count} Stimmen",
    sharedBy: "Geteilt von {name}",
    moreOptions: "Weitere Optionen",
    saveMeal: "Gericht speichern",
    savingMeal: "Wird gespeichert …",
    optimizingImage: "Bild wird optimiert …",
    mealSaved: "Gericht gespeichert",
    mealNote: "Notiz zum Gericht",
    recipe: "Rezept",
    dietaryTags: "Ernährungsmerkmale",
    dietaryVegetarian: "Vegetarisch",
    dietaryVegan: "Vegan",
    dietaryGlutenFree: "Glutenfrei",
    dietaryDairyFree: "Milchfrei",
    dietaryNutFree: "Nussfrei",
    dietaryPescatarian: "Pescetarisch",
    dietaryHalal: "Halal",
    dietaryKosher: "Koscher",
    dietaryKeto: "Keto",
    dietaryLowCarb: "Kohlenhydratarm",
    dietaryInfo:
      "Die Merkmale stammen von dir und ersetzen keine Allergen- oder Ernährungsberatung.",
    editMeal: "Gericht bearbeiten",
    saveMealChanges: "Änderungen speichern",
    mealUpdated: "Gericht aktualisiert",
    cannotEditMeal: "Du kannst nur deine eigenen Gerichte bearbeiten",
    cannotDeleteMeal: "Du kannst nur deine eigenen Gerichte löschen",
    mealPermissionMigrationFailed:
      "Berechtigungen deiner Gerichte konnten nicht vorbereitet werden",
    yourRating: "Deine Bewertung",
    howDidItLand: "Wie kam es an?",
    saveStarRating: "{count}-Sterne-Bewertung speichern",
    chooseRating: "Bewertung auswählen",
    ratedByTable: "Von Gruppenmitgliedern bewertet",
    people: "{count} Personen",
    you: "du",
    deleteMeal: "Gericht löschen",
    confirmDeleteMeal: "Dieses Gericht vom Tisch löschen?",
    newMemory: "Neues Gericht",
    newMemoryNote: "Keine Notiz hinzugefügt.",
    whatDidYouMake: "Was hast du gekocht?",
    newMemoryCopy: "Ergänze Details zum Gericht.",
    dishName: "Name des Gerichts",
    dishNamePlaceholder: "z. B. Zitronen-Ricotta-Pasta",
    date: "Datum",
    whichCircle: "Welche Gruppe?",
    optional: "optional",
    recipePlaceholder: "Rezeptlink oder Name einfügen",
    recipeSource: "Rezeptquelle / Link",
    basePortions: "Portionen im Originalrezept",
    ingredientCategories: "Zutatenkategorien",
    ingredientCategoriesHint:
      "Eigene Kategorien wie feucht, trocken, Sauce oder Garnitur anlegen.",
    addCategory: "Kategorie hinzufügen",
    ingredients: "Zutaten",
    addIngredient: "Zutat hinzufügen",
    ingredientName: "Zutat",
    ingredientNamePlaceholder: "z. B. Mehl",
    ingredientAmount: "Menge",
    ingredientUnit: "Einheit",
    ingredientUnitPlaceholder: "g, ml, Prise, Handvoll, Packung …",
    unitTeaspoon: "TL",
    unitTeaspoonPlural: "TL",
    unitTablespoon: "EL",
    unitTablespoonPlural: "EL",
    unitCup: "Tasse",
    unitCupPlural: "Tassen",
    unitPinch: "Prise",
    unitPinchPlural: "Prisen",
    unitHandful: "Handvoll",
    unitHandfulPlural: "Handvoll",
    unitPackage: "Packung",
    unitPackagePlural: "Packungen",
    unitPiece: "Stück",
    unitPiecePlural: "Stück",
    ingredientCategory: "Zutatenkategorie",
    otherCategory: "Sonstiges",
    removeCategory: "{category} entfernen",
    instructions: "Zubereitung",
    addStep: "Schritt hinzufügen",
    describeStep: "Schritt beschreiben …",
    insertLinkedAmount: "Verknüpfte Menge einfügen:",
    servings: "Portionen",
    metric: "Metrisch",
    imperial: "US-Maße",
    openRecipeSource: "Rezeptquelle öffnen",
    method: "Zubereitung",
    notePlaceholder: "Was hat dieses Essen besonders gemacht?",
    addPhoto: "Foto hinzufügen",
    swapPhoto: "Tischfoto ersetzen",
    fileHelp: "Bilder bis 10 MB · als optimiertes JPG gespeichert",
    sharedWithCircle: "Mit deiner Gruppe geteilt",
    noGroupMeal: "Keiner Gruppe zugeordnet",
    addToTable: "Zum Tisch hinzufügen",
    closeDialog: "Dialog schließen",
    manageCircle: "Gruppe verwalten",
    circleName: "Gruppenname",
    circleColor: "Gruppenfarbe",
    createCircle: "Gruppe erstellen",
    saveCircle: "Gruppe speichern",
    deleteCircle: "Gruppe löschen",
    confirmDeleteCircle:
      "„{name}“ löschen? Die Gerichte haben danach keine Gruppe.",
    unsorted: "Keine Gruppe",
    noGroup: "Keine Gruppe",
    circleCreated: "Gruppe erstellt",
    circleUpdated: "Gruppe aktualisiert",
    circleDeleted: "Gruppe gelöscht",
    groupCleanupFailed:
      "Die Gruppe wurde gelöscht, aber das Einladungsteam konnte nicht entfernt werden",
    cannotDeleteCircle: "Gruppe konnte nicht gelöscht werden",
    cannotManageGroup: "Du kannst nur Gruppen verwalten, die dir gehören.",
    groupAdminRequired: "Nur der Gruppenadmin kann das tun.",
    groupMemberNotFound: "Dieses Gruppenmitglied wurde nicht gefunden.",
    groupAdminProtected: "Der Gruppenadmin kann nicht entfernt werden.",
    usernameNotFound:
      "Es wurde kein RateMyPlate-Konto für @{username} gefunden.",
    alreadyGroupMember: "Du bist bereits Mitglied dieser Gruppe.",
    groupSharingUnavailable: "Die Gruppenfreigabe ist nicht eingerichtet.",
    inviteNotificationsUnavailable:
      "Gruppeneinladungen sind nicht eingerichtet.",
    halfStarSyncUnavailable:
      "Halbe Sterne können erst synchronisiert werden, wenn die optionale Spalte „valueHalf“ zur Appwrite-Bewertungstabelle hinzugefügt wurde.",
    accessDenied: "Du hast dafür keine Berechtigung.",
    appwriteSetupFailed:
      "Appwrite ist nicht vollständig eingerichtet. Bitte wende dich an den Administrator.",
    appwriteFailure:
      "Die Appwrite-Anfrage ist fehlgeschlagen. Bitte versuche es erneut.",
    sessionStartFailed:
      "Deine Sitzung konnte nicht gestartet werden. Bitte versuche es erneut.",
    authFailed: "E-Mail-Adresse oder Passwort ist nicht korrekt.",
    signInRequired: "Melde dich an, um fortzufahren.",
    unexpectedError: "Ein Fehler ist aufgetreten. Bitte versuche es erneut.",
    noNotifications: "Keine neuen Benachrichtigungen",
    mealAdded: "Gericht zum Tisch hinzugefügt",
    mealDeleted: "Gericht vom Tisch entfernt",
    ratingSaved: "Deine Bewertung ist auf dem Tisch",
    savedLocally:
      "Auf diesem Gerät gespeichert. Appwrite-Synchronisierung nicht verfügbar.",
    ratingSavedLocally: "Bewertung lokal gespeichert",
    couldNotLoad: "Dein Tisch konnte noch nicht geladen werden",
    language: "Sprache",
    tableGuest: "Tischgast",
    switchToGerman: "Deutsch",
    switchToEnglish: "English",
    changeProfilePhoto: "Profilfoto ändern",
    profileUpdated: "Profilfoto aktualisiert",
    profileUpdateFailed: "Profilfoto konnte nicht aktualisiert werden",
    imageRequired: "Wähle zuerst ein Bild aus.",
    imageProcessingFailed:
      "Das Bild konnte nicht verarbeitet werden. Bitte wähle ein anderes Bild aus.",
    inviteEmail: "Per E-Mail einladen",
    inviteUsername: "Per Benutzername einladen",
    inviteSent: "Einladung gesendet",
    groupMembers: "Gruppenmitglieder",
    groupAdmin: "Gruppenadmin",
    removeMember: "Entfernen",
    memberRemoved: "Mitglied entfernt",
    memberRemoveFailed: "Mitglied konnte nicht entfernt werden",
    membersLoadFailed: "Gruppenmitglieder konnten nicht geladen werden",
    membersLoading: "Keine Mitglieder gefunden",
    invitePending: "Einladung ausstehend",
    noUsernameMatches: "Keine passenden Benutzernamen gefunden",
    profilesUnavailable:
      "Benutzervorschläge nicht verfügbar. Prüfe die Berechtigungen der Profiltabelle.",
    reviewOptional: "Bewertungstext (optional)",
    reviewPlaceholder: "Wie fandest du dieses Gericht?",
    markAllRead: "Alle gelesen",
    groupInviteNotification: "{sender} hat dich in „{group}“ eingeladen",
    notificationRead: "Gelesen",
    notificationUnread: "Neu",
    removeSavedMeal: "Aus gespeicherten Gerichten entfernen",
  },
};

export function translate(
  language: Language,
  key: string,
  variables: Record<string, string | number> = {},
) {
  const template = translations[language][key] ?? translations.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, variable: string) =>
    String(variables[variable] ?? `{${variable}}`),
  );
}

const ingredientUnitKeys: Record<string, string> = {
  tsp: "unitTeaspoon",
  teaspoon: "unitTeaspoon",
  teaspoons: "unitTeaspoon",
  tl: "unitTeaspoon",
  teelöffel: "unitTeaspoon",
  tbsp: "unitTablespoon",
  tablespoon: "unitTablespoon",
  tablespoons: "unitTablespoon",
  el: "unitTablespoon",
  esslöffel: "unitTablespoon",
  cup: "unitCup",
  cups: "unitCup",
  tasse: "unitCup",
  tassen: "unitCup",
  pinch: "unitPinch",
  pinches: "unitPinch",
  prise: "unitPinch",
  prisen: "unitPinch",
  handful: "unitHandful",
  handfuls: "unitHandful",
  handvoll: "unitHandful",
  package: "unitPackage",
  packages: "unitPackage",
  packung: "unitPackage",
  packungen: "unitPackage",
  piece: "unitPiece",
  pieces: "unitPiece",
  stück: "unitPiece",
  stuck: "unitPiece",
};

export function translateIngredientUnit(
  language: Language,
  unit: string,
  amount: number,
) {
  const key = ingredientUnitKeys[unit.trim().toLocaleLowerCase()];
  if (!key) return unit;
  const plural = Math.abs(amount - 1) > Number.EPSILON;
  return translate(language, plural ? `${key}Plural` : key);
}

export function translateErrorMessage(language: Language, message: string) {
  const text = message.trim();
  if (!text) return null;
  if (Object.values(translations[language]).includes(text)) return text;

  const usernameMatch = text.match(
    /no RateMyPlate user was found for @([\w.-]+)/i,
  );
  if (usernameMatch)
    return translate(language, "usernameNotFound", {
      username: usernameMatch[1],
    });
  if (/valueHalf/i.test(text))
    return translate(language, "halfStarSyncUnavailable");
  if (/you can only edit your own meals/i.test(text))
    return translate(language, "cannotEditMeal");
  if (/you can only delete your own meals/i.test(text))
    return translate(language, "cannotDeleteMeal");
  if (/already a member|you are already a member/i.test(text))
    return translate(language, "alreadyGroupMember");
  if (/group admin cannot be removed/i.test(text))
    return translate(language, "groupAdminProtected");
  if (/group member could not be found/i.test(text))
    return translate(language, "groupMemberNotFound");
  if (/only (the )?group (admin|owner)|only the group admin/i.test(text))
    return translate(language, "groupAdminRequired");
  if (
    /you can only manage groups you own|you can only delete groups you own/i.test(
      text,
    )
  )
    return translate(language, "cannotManageGroup");
  if (
    /group invites are not configured|group invite notifications are not configured/i.test(
      text,
    )
  )
    return translate(language, "inviteNotificationsUnavailable");
  if (/group sharing is not configured|groups are not configured/i.test(text))
    return translate(language, "groupSharingUnavailable");
  if (
    /profile(s)?.*(not configured|not found)|user suggestions are unavailable/i.test(
      text,
    )
  )
    return translate(language, "profilesUnavailable");
  if (/choose an image first|image id is required/i.test(text))
    return translate(language, "imageRequired");
  if (
    /image not found|could not be decoded|could not be converted|could not be prepared for upload|this file is not an image/i.test(
      text,
    )
  )
    return translate(language, "imageProcessingFailed");
  if (
    /you cannot change this notification|group team could not be verified|do not have access/i.test(
      text,
    )
  )
    return translate(language, "accessDenied");
  if (
    /only the group admin can create its group record|only the group admin can unassign its meals/i.test(
      text,
    )
  )
    return translate(language, "groupAdminRequired");
  if (
    /invalid (email|credentials|password)|email or password did not work|authentication failed/i.test(
      text,
    )
  )
    return translate(language, "authFailed");
  if (/sign in to continue|unauthenticated/i.test(text))
    return translate(language, "signInRequired");
  if (
    /do not have access|not authorized|permission denied|cross-origin request rejected/i.test(
      text,
    )
  )
    return translate(language, "accessDenied");
  if (
    /table.+(not found|does not exist)|requested id.+could not be found|not fully configured|not configured/i.test(
      text,
    )
  )
    return translate(language, "appwriteSetupFailed");
  if (
    /failed to fetch|network error|request failed|unable to load|could not load/i.test(
      text,
    )
  )
    return translate(language, "appwriteFailure");
  return null;
}
