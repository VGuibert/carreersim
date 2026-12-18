export interface Career {
  codeRome: string;
  intitule: string;
  description?: string;
}

export interface CompetencyCategory {
  categorie: string;
  competences_identifiees: string[];
  note?: string;
}

export interface CareerAnalysis {
  competences_fournies: string[];
  competences_communes: CompetencyCategory[];
  competences_manquantes: string[];
}

export interface FranceTravailCareerResponse {
  code: string;
  metier: {
    code: string;
    libelle: string;
  };
}
