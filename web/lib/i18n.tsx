"use client";

import { createContext, useContext, useEffect, useState } from "react";

/**
 * English / French interface text for the desk.
 *
 * Only the interface is translated. Values, notes and quotes come from the
 * documents and are shown exactly as extracted — French documents stay French,
 * English stays English.
 */

export type Lang = "en" | "fr";

const MONTHS: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  fr: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."],
};

const COUNTRIES: Record<Lang, Record<string, string>> = {
  en: { CA: "Canada", US: "USA", MX: "Mexico", TW: "Taiwan", CN: "China", DE: "Germany", FR: "France" },
  fr: { CA: "Canada", US: "États-Unis", MX: "Mexique", TW: "Taïwan", CN: "Chine", DE: "Allemagne", FR: "France" },
};

/** Public tariff-heading descriptions for the codes the documents use. */
const HS_HEADINGS: Record<Lang, Record<string, string>> = {
  en: {
    "7326.90": "Other articles of iron or steel.",
    "8431.39": "Parts of lifting, handling, loading or unloading machinery (heading 84.28).",
  },
  fr: {
    "7326.90": "Autres ouvrages en fer ou en acier.",
    "8431.39":
      "Parties de machines de levage, de manutention, de chargement ou de déchargement (no 84.28).",
  },
};

const MISSING_ITEMS: Record<Lang, Record<string, string>> = {
  en: {
    evidence_on_file: "origin evidence",
    origin: "a proven country of origin",
    melt_cast: "melt / cast country",
    supplier_cusma_cert: "CUSMA certificate",
    input_description: "description",
    supplier: "supplier",
  },
  fr: {
    evidence_on_file: "preuve d’origine",
    origin: "un pays d’origine prouvé",
    melt_cast: "pays de fusion / coulée",
    supplier_cusma_cert: "certificat ACEUM",
    input_description: "description",
    supplier: "fournisseur",
  },
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const en = {
  product: "Product",
  stepDocs: (n: number) => `Documents read · ${n}`,
  stepInputs: "Check inputs",
  needProof: (n: number) => `${n} ${plural(n, "needs", "need")} proof`,
  allProven: "All proven",
  stepHs: "Confirm HS code",
  oneSuggestion: "1 suggestion",
  codesFound: (n: number) => `${n} codes found`,
  confirmedCode: (code: string) => `Confirmed ${code}`,
  noConflict: "No conflict",
  stepSign: "Sign & publish passport",
  passport: "Preview product passport",
  question: (part: string) => `Can ${part} ship duty-free under CUSMA?`,
  languageLabel: "Interface language",

  dropTitle: "Drop documents here",
  dropBody:
    "Invoices, mill certificates, POs, supplier declarations, EDI, photos. PDF, Excel, Word, email. English or French. Files stay on this computer; nothing is uploaded.",
  dropActive: "Release to add these files",
  choose: "Choose files",
  dropStatus: (n: number, date: string) => `${n} files read · last run ${date}`,
  queueTitle: (n: number) => `${n} new ${plural(n, "file", "files")} waiting`,
  queued: "Queued for the next pipeline run",
  clear: "Clear",

  answerLabel: "Answer today",
  notYet: "NOT YET",
  ready: "READY FOR SIGN-OFF",
  fixN: (n: number) => `Fix the ${n} ${plural(n, "item", "items")} below and this can go to sign-off.`,
  readyText: "Every open decision is made. A person still signs the certificate.",
  inputsCard: "Inputs with origin proof",
  inputsCaption: "Amber share: inputs we can’t prove yet",
  fieldsCard: "Fields backed by documents",
  fieldsCaption: "Each one links to the document it came from",

  todoTitle: (n: number) => `Your to-do · ${n}`,
  supplierTitle: (s: string) => `Get origin proof from ${s}`,
  supplierDetail: (inputs: string, items: string) => `${inputs}: no ${items} on file.`,
  draftEmail: "Draft request email",
  draft: {
    title: (supplier: string) => `Email to ${supplier}`,
    hint: "Copy it into your email app and add the supplier’s address.",
    subject: "Subject",
    message: "Message",
    copy: "Copy email",
    copied: "Copied",
    copyFailed: "Couldn’t copy automatically. Select the text and copy it.",
    close: "Close",
  },
  review: "Review",
  done: "Done",
  allDone: "Nothing left to decide.",
  hsTaskTitle: "Confirm the HS code",
  hsTaskDetail: (codes: string) => `Your documents use different codes (${codes}). We suggest one below.`,
  hsTaskDone: (code: string, name: string | null) => (name ? `${name} chose ${code}.` : `Chosen: ${code}.`),
  fieldTask: {
    steel_melt_pour_country: {
      title: "Check where the steel was melted",
      detail: (v: string) => `Sources name more than one country: ${v}.`,
    },
    origin_criterion: {
      title: "Back up the origin criterion",
      detail: (v: string) =>
        `The certificate claims criterion ${v}, but no cost roll-up or rule analysis is on file.`,
    },
  } as Record<string, { title: string; detail: (v: string) => string }>,
  fieldTaskFallback: (label: string) => `Review: ${label}`,

  inputsTitle: (part: string, n: number) => `What goes into ${part} · ${n} inputs`,
  colInput: "Input",
  colSupplier: "Supplier",
  colMadeIn: "Made in",
  colEvidence: "Evidence on file",
  colProof: "Proof",
  proof: { proven: "Proven", gaps: "Gaps", none: "Missing" },
  outsideCusma: "outside CUSMA",
  unknown: "Unknown",

  hsTitle: "HS code · we suggest, you decide",
  hsChecked: (n: number) => `${n} documents checked`,
  suggested: "SUGGESTED",
  suggestedWhy: (n: number, m: number) => `${n} of ${m} documents use this code`,
  foundIn: "Found in",
  confirm: (code: string) => `Confirm ${code}`,
  use: (code: string) => `Use ${code}`,
  disclaimer: "Not a customs ruling. Your choice is logged with your name, in this browser only.",
  chosen: (code: string, name: string | null) => (name ? `${name} chose ${code}.` : `Chosen: ${code}.`),
  undo: "Undo",
  seeSources: (n: number) => `See all ${n} sources`,
  readOnly: "You’re signed in as a viewer, so decisions are read-only.",

  signInTitle: "Sign in to Origin Desk",
  signInBody: "Choose who you are. Decisions are logged under this name.",
  demoNote: "Demo sign-in: no password, no server. Your choice is kept in this browser.",
  roleApprover: "Approver",
  roleViewer: "Read-only",
  approverDesc: "Can confirm and accept decisions. Each one is logged with this name.",
  viewerDesc: "Can see every field and source, but can’t confirm or accept anything.",
  viewerName: "Viewer",
  signOut: "Sign out",

  approvalsTitle: (n: number) => `Approvals log · ${n}`,
  approvalsEmpty: "No decisions recorded yet.",
  approvalsNote: "Kept in this browser only. Undoing a decision adds an entry; nothing is erased.",
  colWhen: "When",
  colWho: "Who",
  colDecision: "Decision",
  logHsSet: (code: string) => `Set HS code to ${code}`,
  logHsCleared: (code: string) => `Undid HS code ${code}`,
  logHsRuling: (code: string) => `Rejected HS code ${code} · asked for a ruling`,

  nav: { label: "Main", review: "Review", passports: "Passports", admin: "Admin" },

  admin: {
    title: "Admin",
    sections: "Admin sections",
    documents: "Documents",
    approvals: "Recent approvals",
    sharing: "Data & sharing",
    statFiles: "Files in the data room",
    statOcr: "Scans read with OCR",
    statFrench: "In French",
    statDuplicates: (n: number): string => (n === 1 ? "Duplicate copy found" : "Duplicate copies found"),
    search: "Search documents",
    allStatuses: "All statuses",
    colFile: "File",
    colReadAs: "Read as",
    colLanguage: "Language",
    colStatus: "Status",
    readAs: {
      pdf_text: "PDF · text",
      scan_ocr: "Scan · OCR",
      photo_ocr: "Photo · OCR",
      spreadsheet: "Spreadsheet",
      csv: "CSV",
      word: "Word document",
      email: "Email",
      edi: "EDI",
      text: "Text",
      calendar: "Calendar",
      other: "Other",
    } as Record<string, string>,
    status: {
      evidence: "Used as evidence",
      in_scope: "In scope · not cited",
      duplicate: "Duplicate · original kept",
      out_scope: "Outside CUSMA scope",
      misc: "Excluded · misc folder",
    } as Record<string, string>,
    duplicateOf: (path: string) => `Copy of ${path}`,
    showing: (shown: number, total: number) => `${shown} of ${total} files`,
    showAll: (n: number) => `Show all ${n} files`,
    showFewer: "Show fewer",
    noMatch: "No files match.",
    noInventory: "The document list is not available: run tools/export_inventory.py with Data/ in place.",
    approvalsEmpty: "No decisions recorded in this browser yet.",
    exportLog: "Export full log (CSV)",
    storedIn: "Documents stored in",
    storedValue: "Data/Avonbrook · on this computer, never uploaded",
    publish: "Publish product passports",
    publishSub: "Anyone with the link or QR code can read the /passport pages.",
    agents: "Let buyers’ AI agents ask questions",
    agentsSub: "Read-only answers with evidence links, through the MCP server.",
    demoSwitches: "Demo switches: they don’t change anything yet and reset when the page reloads.",
    approverOnly: "Only an approver can change these.",
    signedInAs: "Signed in as",
  },

  mobile: {
    addDocument: "Add a document",
    uploadFile: "Upload file",
    back: "Back",
    close: "Close",
    conflict: "Conflict",
    inferred: "Inferred",
    accept: (code: string) => `Accept ${code}`,
    reject: "Reject · ask for ruling",
    also: (list: string) => `Also: ${list}`,
    answers: "Answers",
    allFields: (n: number) => `All ${n} fields and their sources`,
    openInList: "Open in the full field list",
    ruled: (name: string, code: string) => `${name} rejected ${code} and asked for a ruling.`,
    passport: "Product passport",
  },

  evidenceTitle: (n: number) => `All fields and their sources · ${n}`,
  evidenceDesc: "Every value, its status, and the page or cell it came from.",
  evidenceNote: "",

  tips: {
    count: (i: number, n: number) => `${i} / ${n}`,
    skip: "Skip",
    next: "Next",
    done: "Got it",
    replay: "Show tips again",
    verdict: {
      title: "Start with the answer",
      body: (part: string) =>
        `This card says whether ${part} can go to sign-off today, and how many items still stand in the way.`,
    },
    todo: {
      title: "Work through your to-do list",
      body: () =>
        "Each item is something the documents can’t settle on their own: missing supplier proof, a conflict, or a claim nothing backs up. “Review” jumps straight to the evidence.",
    },
    hs: {
      title: "Confirm the HS code",
      body: () =>
        "Your documents use different codes. We suggest the one most of them use; an approver confirms it, and the decision is logged with their name.",
    },
  } as {
    count: (i: number, n: number) => string;
    skip: string;
    next: string;
    done: string;
    replay: string;
  } & Record<"verdict" | "todo" | "hs", { title: string; body: (part: string) => string }>,

  scanPassport: "Scan to open on a phone",
  qrLabel: "QR code for the product passport",

  pp: {
    label: "Digital Product Passport",
    status: (confirmed: number, total: number) => `Draft · ${confirmed} of ${total} fields backed by documents`,
    product: "Product",
    maker: "Maker",
    hsCode: "HS code",
    customerPn: "Customer part no.",
    pending: "Pending confirmation",
    hsPendingWhy: (codes: string) =>
      `The documents use different codes (${codes}). A person at Avonbrook has to confirm one.`,
    hsConfirmedBy: (name: string) => `Confirmed by ${name} (saved on this device).`,
    hsConfirmedReview: "Every document that states it agrees.",
    materials: "Materials & origin",
    beingVerified: "Being verified",
    whyVerifying: "Why it’s being verified",
    missingProof: (items: string) => `No ${items} on file yet.`,
    whereFrom: "Where this comes from",
    tapHint: "Tap any line to open the document and page it was read from.",
    example: (label: string, doc: string, page: string) => `e.g. ${label} → ${doc}, ${page}`,
    page: (n: number) => `p. ${n}`,
    cell: (sheet: string, cell: string) => `sheet ${sheet}, cell ${cell}`,
    quoted: "Quoted from the document",
    openPage: "Open full page",
    moreSources: (n: number) => `${n} more ${plural(n, "source", "sources")}`,
    noSource: "No document supplies this yet.",
    footer: (date: string) =>
      `Data owned by Avonbrook Precision Works. Generated ${date} from the evidence review. Not a customs ruling.`,
    toDesk: "Open the review desk",
  },

  email: {
    subject: (part: string) => `Origin documentation request for ${part}`,
    body: (supplier: string, part: string, lines: string) =>
      `Hello ${supplier} team,\n\nWe are preparing a CUSMA certification of origin for ${part}. For the items below, we do not yet have origin documentation on file:\n\n${lines}\n\nCould you send a supplier declaration or certificate of origin for these items, including the melt / cast country where it applies?\n\nThank you,\nAvonbrook Precision Works`,
  },
};

export type Strings = typeof en;

const fr: Strings = {
  product: "Produit",
  stepDocs: (n) => `Documents lus · ${n}`,
  stepInputs: "Vérifier les intrants",
  needProof: (n) => `${n} à prouver`,
  allProven: "Tous prouvés",
  stepHs: "Confirmer le code SH",
  oneSuggestion: "1 suggestion",
  codesFound: (n) => `${n} codes trouvés`,
  confirmedCode: (code) => `Confirmé ${code}`,
  noConflict: "Aucun conflit",
  stepSign: "Signer et publier le passeport",
  passport: "Aperçu du passeport produit",
  question: (part) => `${part} peut-il être expédié en franchise sous l’ACEUM ?`,
  languageLabel: "Langue de l’interface",

  dropTitle: "Déposez vos documents ici",
  dropBody:
    "Factures, certificats d’usine, bons de commande, déclarations de fournisseurs, EDI, photos. PDF, Excel, Word, courriel. En anglais ou en français. Les fichiers restent sur cet ordinateur; rien n’est téléversé.",
  dropActive: "Relâchez pour ajouter ces fichiers",
  choose: "Choisir des fichiers",
  dropStatus: (n, date) => `${n} fichiers lus · dernière analyse ${date}`,
  queueTitle: (n) => `${n} ${plural(n, "nouveau fichier", "nouveaux fichiers")} en attente`,
  queued: "En attente de la prochaine analyse",
  clear: "Effacer",

  answerLabel: "Réponse aujourd’hui",
  notYet: "PAS ENCORE",
  ready: "PRÊT POUR SIGNATURE",
  fixN: (n) => `Réglez ${plural(n, "le point", `les ${n} points`)} ci-dessous et le dossier pourra être signé.`,
  readyText: "Toutes les décisions sont prises. Une personne signe encore le certificat.",
  inputsCard: "Intrants avec preuve d’origine",
  inputsCaption: "Part orange : intrants que nous ne pouvons pas encore prouver",
  fieldsCard: "Champs appuyés par des documents",
  fieldsCaption: "Chacun renvoie au document d’origine",

  todoTitle: (n) => `Vos tâches · ${n}`,
  supplierTitle: (s) => `Obtenir une preuve d’origine de ${s}`,
  supplierDetail: (inputs, items) => `${inputs} : aucun(e) ${items} au dossier.`,
  draftEmail: "Rédiger le courriel",
  draft: {
    title: (supplier) => `Courriel à ${supplier}`,
    hint: "Copiez-le dans votre logiciel de courriel et ajoutez l’adresse du fournisseur.",
    subject: "Objet",
    message: "Message",
    copy: "Copier le courriel",
    copied: "Copié",
    copyFailed: "La copie automatique a échoué. Sélectionnez le texte et copiez-le.",
    close: "Fermer",
  },
  review: "Examiner",
  done: "Fait",
  allDone: "Plus aucune décision à prendre.",
  hsTaskTitle: "Confirmer le code SH",
  hsTaskDetail: (codes) => `Vos documents utilisent des codes différents (${codes}). Nous en suggérons un ci-dessous.`,
  hsTaskDone: (code, name) => (name ? `${name} a choisi ${code}.` : `Choisi : ${code}.`),
  fieldTask: {
    steel_melt_pour_country: {
      title: "Vérifier où l’acier a été fondu",
      detail: (v) => `Les sources nomment plus d’un pays : ${v}.`,
    },
    origin_criterion: {
      title: "Justifier le critère d’origine",
      detail: (v) =>
        `Le certificat revendique le critère ${v}, mais aucun calcul de coûts ni analyse de règle n’est au dossier.`,
    },
  },
  fieldTaskFallback: (label) => `Examiner : ${label}`,

  inputsTitle: (part, n) => `Ce qui entre dans ${part} · ${n} intrants`,
  colInput: "Intrant",
  colSupplier: "Fournisseur",
  colMadeIn: "Fabriqué en",
  colEvidence: "Preuve au dossier",
  colProof: "Preuve",
  proof: { proven: "Prouvé", gaps: "Lacunes", none: "Manquante" },
  outsideCusma: "hors ACEUM",
  unknown: "Inconnu",

  hsTitle: "Code SH · nous suggérons, vous décidez",
  hsChecked: (n) => `${n} documents vérifiés`,
  suggested: "SUGGÉRÉ",
  suggestedWhy: (n, m) => `${n} documents sur ${m} utilisent ce code`,
  foundIn: "Trouvé dans",
  confirm: (code) => `Confirmer ${code}`,
  use: (code) => `Utiliser ${code}`,
  disclaimer:
    "Ceci n’est pas une décision douanière. Votre choix est consigné à votre nom, dans ce navigateur seulement.",
  chosen: (code, name) => (name ? `${name} a choisi ${code}.` : `Choisi : ${code}.`),
  undo: "Annuler",
  seeSources: (n) => `Voir les ${n} sources`,
  readOnly: "Vous êtes connecté en lecture seule; les décisions sont désactivées.",

  signInTitle: "Connexion à Origin Desk",
  signInBody: "Choisissez qui vous êtes. Les décisions sont consignées sous ce nom.",
  demoNote: "Connexion de démonstration : aucun mot de passe, aucun serveur. Votre choix reste dans ce navigateur.",
  roleApprover: "Approbateur",
  roleViewer: "Lecture seule",
  approverDesc: "Peut confirmer et accepter les décisions. Chacune est consignée sous ce nom.",
  viewerDesc: "Peut voir tous les champs et toutes les sources, mais ne peut rien confirmer ni accepter.",
  viewerName: "Lecteur",
  signOut: "Se déconnecter",

  approvalsTitle: (n) => `Journal des approbations · ${n}`,
  approvalsEmpty: "Aucune décision enregistrée.",
  approvalsNote:
    "Conservé dans ce navigateur seulement. Annuler une décision ajoute une entrée; rien n’est effacé.",
  colWhen: "Quand",
  colWho: "Qui",
  colDecision: "Décision",
  logHsSet: (code) => `Code SH fixé à ${code}`,
  logHsCleared: (code) => `Code SH ${code} annulé`,
  logHsRuling: (code) => `Code SH ${code} rejeté · décision demandée`,

  nav: { label: "Principal", review: "Revue", passports: "Passeports", admin: "Administration" },

  admin: {
    title: "Administration",
    sections: "Sections de l’administration",
    documents: "Documents",
    approvals: "Approbations récentes",
    sharing: "Données et partage",
    statFiles: "Fichiers dans la salle de données",
    statOcr: "Numérisations lues par OCR",
    statFrench: "En français",
    statDuplicates: (n) => (n === 1 ? "Doublon trouvé" : "Doublons trouvés"),
    search: "Rechercher des documents",
    allStatuses: "Tous les statuts",
    colFile: "Fichier",
    colReadAs: "Lu comme",
    colLanguage: "Langue",
    colStatus: "Statut",
    readAs: {
      pdf_text: "PDF · texte",
      scan_ocr: "Numérisation · OCR",
      photo_ocr: "Photo · OCR",
      spreadsheet: "Tableur",
      csv: "CSV",
      word: "Document Word",
      email: "Courriel",
      edi: "EDI",
      text: "Texte",
      calendar: "Calendrier",
      other: "Autre",
    },
    status: {
      evidence: "Utilisé comme preuve",
      in_scope: "Dans le périmètre · non cité",
      duplicate: "Doublon · original conservé",
      out_scope: "Hors du périmètre ACEUM",
      misc: "Exclu · dossier divers",
    },
    duplicateOf: (path) => `Copie de ${path}`,
    showing: (shown, total) => `${shown} fichiers sur ${total}`,
    showAll: (n) => `Afficher les ${n} fichiers`,
    showFewer: "Afficher moins",
    noMatch: "Aucun fichier ne correspond.",
    noInventory:
      "La liste des documents n’est pas disponible : exécutez tools/export_inventory.py avec Data/ en place.",
    approvalsEmpty: "Aucune décision enregistrée dans ce navigateur.",
    exportLog: "Exporter le journal complet (CSV)",
    storedIn: "Documents stockés dans",
    storedValue: "Data/Avonbrook · sur cet ordinateur, jamais téléversé",
    publish: "Publier les passeports produit",
    publishSub: "Toute personne ayant le lien ou le code QR peut lire les pages /passport.",
    agents: "Permettre aux agents IA des acheteurs de poser des questions",
    agentsSub: "Réponses en lecture seule avec liens vers les preuves, via le serveur MCP.",
    demoSwitches:
      "Interrupteurs de démonstration : ils ne changent encore rien et se réinitialisent au rechargement.",
    approverOnly: "Seul un approbateur peut les modifier.",
    signedInAs: "Connecté en tant que",
  },

  mobile: {
    addDocument: "Ajouter un document",
    uploadFile: "Téléverser un fichier",
    back: "Retour",
    close: "Fermer",
    conflict: "Conflit",
    inferred: "Déduit",
    accept: (code) => `Accepter ${code}`,
    reject: "Rejeter · demander une décision",
    also: (list) => `Aussi : ${list}`,
    answers: "Réponses",
    allFields: (n) => `Les ${n} champs et leurs sources`,
    openInList: "Ouvrir dans la liste complète",
    ruled: (name, code) => `${name} a rejeté ${code} et demandé une décision.`,
    passport: "Passeport produit",
  },

  evidenceTitle: (n) => `Tous les champs et leurs sources · ${n}`,
  evidenceDesc: "Chaque valeur, son statut, et la page ou la cellule d’où elle provient.",
  evidenceNote:
    "Les noms de champs, les valeurs et les notes proviennent des documents et du pipeline; ils ne sont pas traduits.",

  tips: {
    count: (i, n) => `${i} / ${n}`,
    skip: "Passer",
    next: "Suivant",
    done: "Compris",
    replay: "Revoir les conseils",
    verdict: {
      title: "Commencez par la réponse",
      body: (part) =>
        `Cette carte indique si ${part} peut être signé aujourd’hui, et combien de points bloquent encore.`,
    },
    todo: {
      title: "Avancez dans vos tâches",
      body: () =>
        "Chaque point est une chose que les documents ne règlent pas seuls : une preuve fournisseur manquante, un conflit ou une affirmation non appuyée. « Examiner » mène directement à la preuve.",
    },
    hs: {
      title: "Confirmez le code SH",
      body: () =>
        "Vos documents utilisent des codes différents. Nous suggérons celui que la plupart utilisent; un approbateur le confirme, et la décision est consignée à son nom.",
    },
  },

  scanPassport: "Scannez pour l’ouvrir sur un téléphone",
  qrLabel: "Code QR du passeport produit",

  pp: {
    label: "Passeport numérique de produit",
    status: (confirmed, total) => `Brouillon · ${confirmed} champs sur ${total} appuyés par des documents`,
    product: "Produit",
    maker: "Fabricant",
    hsCode: "Code SH",
    customerPn: "N° de pièce client",
    pending: "Confirmation en attente",
    hsPendingWhy: (codes) =>
      `Les documents utilisent des codes différents (${codes}). Une personne chez Avonbrook doit en confirmer un.`,
    hsConfirmedBy: (name) => `Confirmé par ${name} (enregistré sur cet appareil).`,
    hsConfirmedReview: "Tous les documents qui l’indiquent concordent.",
    materials: "Matériaux et origine",
    beingVerified: "En cours de vérification",
    whyVerifying: "Pourquoi c’est en vérification",
    missingProof: (items) => `Aucun(e) ${items} au dossier pour l’instant.`,
    whereFrom: "D’où viennent ces données",
    tapHint: "Touchez une ligne pour ouvrir le document et la page d’où elle a été lue.",
    example: (label, doc, page) => `p. ex. ${label} → ${doc}, ${page}`,
    page: (n) => `p. ${n}`,
    cell: (sheet, cell) => `feuille ${sheet}, cellule ${cell}`,
    quoted: "Extrait du document",
    openPage: "Ouvrir la page complète",
    moreSources: (n) => `${n} ${plural(n, "autre source", "autres sources")}`,
    noSource: "Aucun document ne le fournit pour l’instant.",
    footer: (date) =>
      `Données appartenant à Avonbrook Precision Works. Générées le ${date} à partir de la revue des preuves. Ceci n’est pas une décision douanière.`,
    toDesk: "Ouvrir le bureau de revue",
  },

  email: {
    subject: (part) => `Demande de documents d’origine pour ${part}`,
    body: (supplier, part, lines) =>
      `Bonjour à l’équipe ${supplier},\n\nNous préparons une certification d’origine ACEUM (CUSMA) pour ${part}. Pour les articles ci-dessous, nous n’avons pas encore de preuve d’origine au dossier :\n\n${lines}\n\nPourriez-vous nous faire parvenir une déclaration du fournisseur ou un certificat d’origine pour ces articles, y compris le pays de fusion / coulée s’il y a lieu ?\n\nMerci,\nAvonbrook Precision Works`,
  },
};

const STRINGS: Record<Lang, Strings> = { en, fr };

/** `2026-11-28T03:48:39` -> `Nov 28` / `28 nov.` — string work only, no clock. */
export function shortDate(value: string, lang: Lang): string {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const month = MONTHS[lang][Number(match[1]) - 1];
  const day = String(Number(match[2]));
  return lang === "fr" ? `${day} ${month}` : `${month} ${day}`;
}

/** `2026-11-28T03:48:39` -> `Nov 28, 2026` / `28 nov. 2026`. */
export function longDate(value: string, lang: Lang): string {
  const year = /^(\d{4})-/.exec(value)?.[1];
  const short = shortDate(value, lang);
  if (!year || short === value) return value;
  return lang === "fr" ? `${short} ${year}` : `${short}, ${year}`;
}

export function countryLabel(code: string, lang: Lang): string {
  return COUNTRIES[lang][code.toUpperCase()] ?? code;
}

export function hsHeading(code: string, lang: Lang): string | null {
  return HS_HEADINGS[lang][code] ?? null;
}

export function missingItems(fieldIds: readonly string[], lang: Lang): string {
  return [...new Set(fieldIds)].map((id) => MISSING_ITEMS[lang][id] ?? id.replace(/_/g, " ")).join(", ");
}

interface LangState {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: Strings;
}

const LangContext = createContext<LangState>({ lang: "en", setLang: () => {}, t: en });

const STORAGE_KEY = "origin-desk:lang";

export function LangProvider({ children }: { children: React.ReactNode }) {
  // Always render English first so the prerendered HTML matches hydration,
  // then switch to a remembered choice.
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "fr") setLangState("fr");
    } catch {
      /* storage blocked: stay in English */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* not persisted; still switches for this visit */
    }
  };

  return <LangContext.Provider value={{ lang, setLang, t: STRINGS[lang] }}>{children}</LangContext.Provider>;
}

export function useLang(): LangState {
  return useContext(LangContext);
}
