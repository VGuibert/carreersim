import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { Career, CareerAnalysis } from '../../core/models/career.models';
import { CareerApiService } from '../../core/services/career-api.service';
import { CareerAnalysisResultsComponent } from './career-analysis-results.component';

@Component({
  imports: [CareerAnalysisResultsComponent],
  selector: 'app-analyzer',
  templateUrl: './analyzer.component.html',
})
export class AnalyzerComponent {
  private readonly careerApi = inject(CareerApiService);

  protected readonly searchTerm = signal('');
  protected readonly careers = signal<Career[]>([]);
  protected readonly selectedCareer = signal<Career | null>(null);
  protected readonly selectedFile = signal<File | null>(null);
  protected readonly analysis = signal<CareerAnalysis | null>(null);
  protected readonly isSearching = signal(false);
  protected readonly isAnalyzing = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly isDragging = signal(false);

  protected searchCareers(): void {
    const query = this.searchTerm().trim();
    if (!query || this.isSearching()) return;

    this.errorMessage.set('');
    this.careers.set([]);
    this.selectedCareer.set(null);
    this.analysis.set(null);
    this.isSearching.set(true);

    this.careerApi.searchCareers(query).subscribe({
      next: (careers) => {
        this.careers.set(careers);
        this.isSearching.set(false);
        if (!careers.length) {
          this.errorMessage.set('Aucun métier trouvé. Essayez un autre intitulé.');
        }
      },
      error: (error: unknown) => this.handleError(error, 'La recherche du métier a échoué.'),
    });
  }

  protected onSearchInput(value: string): void {
    this.searchTerm.set(value);
    this.careers.set([]);
    this.selectedCareer.set(null);
    this.analysis.set(null);
    this.errorMessage.set('');
  }

  protected chooseCareer(career: Career): void {
    this.selectedCareer.set(career);
    this.careers.set([]);
    this.searchTerm.set(career.intitule);
    this.analysis.set(null);
    this.errorMessage.set('');
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setFile(input.files?.[0] ?? null);
    input.value = '';
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.isDragging.set(false);
    this.setFile(event.dataTransfer?.files[0] ?? null);
  }

  protected analyze(): void {
    const file = this.selectedFile();
    const career = this.selectedCareer();
    if (!file || !career || this.isAnalyzing()) return;

    this.errorMessage.set('');
    this.analysis.set(null);
    this.isAnalyzing.set(true);
    this.careerApi.analyzeResume(file, career).subscribe({
      next: (analysis) => {
        this.analysis.set(analysis);
        this.isAnalyzing.set(false);
      },
      error: (error: unknown) => this.handleError(error, 'L’analyse du CV a échoué.'),
    });
  }

  protected formatFileSize(size: number): string {
    return size < 1_000_000
      ? `${Math.max(1, Math.round(size / 1_000))} Ko`
      : `${(size / 1_000_000).toFixed(1)} Mo`;
  }

  private setFile(file: File | null): void {
    this.errorMessage.set('');
    this.analysis.set(null);
    if (!file) return;
    this.selectedFile.set(null);
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      this.errorMessage.set('Le fichier doit être au format PDF.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.errorMessage.set('Le fichier ne doit pas dépasser 10 Mo.');
      return;
    }
    this.selectedFile.set(file);
  }

  private handleError(error: unknown, fallback: string): void {
    this.isSearching.set(false);
    this.isAnalyzing.set(false);
    const message =
      error instanceof HttpErrorResponse
        ? error.status === 0
          ? 'Le webhook est injoignable. Vérifiez son URL et sa configuration CORS.'
          : `Le webhook a renvoyé une erreur (${error.status}).`
        : error instanceof Error
          ? error.message
          : fallback;
    this.errorMessage.set(message || fallback);
  }
}
