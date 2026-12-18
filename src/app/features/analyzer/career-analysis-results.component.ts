import { Component, input } from '@angular/core';
import { Career, CareerAnalysis } from '../../core/models/career.models';

@Component({
  selector: 'app-career-analysis-results',
  templateUrl: './career-analysis-results.component.html',
})
export class CareerAnalysisResultsComponent {
  readonly analysis = input.required<CareerAnalysis>();
  readonly career = input.required<Career>();

  protected countCommonCompetencies(): number {
    return this.analysis().competences_communes.reduce(
      (total, category) =>
        total + Math.max(1, category.competences_identifiees.length),
      0,
    );
  }
}
