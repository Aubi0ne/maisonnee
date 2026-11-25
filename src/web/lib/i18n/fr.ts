/** Tous les textes de l'interface (UI en français, cf. DESIGN.md §4). */
export const fr = {
  app: {
    name: "Maisonnée",
    emoji: "🏡",
  },
  common: {
    loading: "Chargement…",
  },
  tabs: {
    label: "Navigation principale",
    today: "Aujourd’hui",
    tasks: "Tâches",
    agenda: "Agenda",
    household: "Foyer",
  },
  today: {
    title: "Aujourd’hui",
    empty: {
      emoji: "🌿",
      title: "Rien de prévu pour l’instant",
      description: "Profite du calme : tes tâches du jour apparaîtront ici.",
    },
  },
  tasks: {
    title: "Tâches",
    empty: {
      emoji: "🧺",
      title: "Aucune tâche pour l’instant",
      description: "Les routines et les tâches ponctuelles du foyer se rangeront ici.",
    },
  },
  agenda: {
    title: "Agenda",
    empty: {
      emoji: "🗓️",
      title: "Ton agenda est libre",
      description: "Les routines prévues et les échéances s’afficheront ici, jour après jour.",
    },
  },
  household: {
    title: "Foyer",
    empty: {
      emoji: "🏡",
      title: "Ton foyer prend forme",
      description: "Les membres et la répartition de la charge apparaîtront ici.",
    },
  },
  badge: {
    auto: "Déclenchement auto : l’app y pense",
    manual: "Déclenchement manuel : à penser",
    late: "En retard",
    pending: "À valider",
  },
  catalogue: {
    title: "Catalogue",
    profile: "Alex Martin",
    sections: {
      buttons: "Boutons",
      buttonsFooter: "Par ligne : normal · désactivé · chargement.",
      avatarTints: "Avatars · 8 teintes",
      avatarTintsFooter: "Initiales ou emoji sur la teinte du membre.",
      avatarSizes: "Avatars · tailles",
      avatarSizesFooter: "24 · 32 · 44 · 72 px.",
      badges: "Badges",
      list: "Liste groupée",
      listFooter: "Pied de section optionnel, en Footnote.",
      emptyState: "État vide",
      skeleton: "Chargement",
    },
    button: {
      primary: "Valider",
      secondary: "Je prends",
      plain: "Plus tard",
      destructive: "Supprimer",
    },
    members: [
      { name: "Alex Martin", emoji: "🦊" },
      { name: "Sam Martin", emoji: "🐼" },
      { name: "Camille", emoji: "🐻" },
      { name: "Jo Durand", emoji: "🐨" },
      { name: "Léa", emoji: "🐯" },
      { name: "Noé Petit", emoji: "🦁" },
      { name: "Inès", emoji: "🐸" },
      { name: "Malo Roux", emoji: "🐙" },
    ],
    listRows: [
      { emoji: "🗑️", title: "Poubelle jaune" },
      { emoji: "🧺", title: "Lessive" },
      { emoji: "🐕", title: "Promenade du chien" },
      { emoji: "🪴", title: "Arroser les plantes" },
    ],
    empty: {
      emoji: "🌿",
      title: "Rien de prévu pour l’instant",
      description: "Profite du calme : tes tâches du jour apparaîtront ici.",
      action: "Créer une tâche",
    },
  },
  notFound: {
    title: "Page introuvable",
    backHome: "Retour à l’accueil",
  },
} as const;
