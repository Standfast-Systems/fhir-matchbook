import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { isPublished, pickRelease } from '../../../core/browsr/scope';
import type { Release } from '../../../core/browsr/types';
import { v3InBallot } from '../../../core/sof/v3';
import { GuideData } from '../guide-data';
import { isR4Release, monthYear, partyText, releaseStatus } from '../guide-format';
import { SQL_ON_FHIR_ID } from '../interactive-guides';
import { SofBigPicture } from './big-picture';
import { SofWalkthrough } from './walkthrough';

const isR5 = (r: Release) => r.fhir.some((f) => f === 'R5' || f === 'R6');

/**
 * SQL on FHIR's interactive guide: the guide's facts, the four-step picture, the walkthrough, and
 * the hand-off to the spec. It has its own address and opens whatever the visitor's scope settings
 * are; it reads the guide list but never changes the table's view or the FHIR release.
 */
@Component({
  selector: 'app-sof-page',
  imports: [SofBigPicture, SofWalkthrough],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sof-page.html',
  styleUrl: './sof-page.scss',
})
export class SofPage {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly guideData = inject(GuideData);

  /** Came here from the guide table in this visit: going back restores its scroll position too. */
  private readonly fromTable = (() => {
    // Read while the navigation here is still running: its previous navigation is where we came from.
    const nav = this.router.currentNavigation();
    const prev = nav ? nav.previousNavigation?.finalUrl : this.router.lastSuccessfulNavigation()?.previousNavigation?.finalUrl;
    const url = prev ? this.router.serializeUrl(prev) : '';
    return url.startsWith('/browsr/guides') && !url.startsWith('/browsr/guides/');
  })();

  /** The guide, from the same data as its row in the table. */
  protected readonly guide = computed(
    () => this.guideData.data()?.guides.find((g) => g.id === SQL_ON_FHIR_ID) ?? null,
  );

  /** The release the guide teaches: the published one its row links with FHIR set to R5. */
  protected readonly release = computed(() => {
    const g = this.guide();
    return g ? (pickRelease(g, { drafts: false, r5: true }) ?? pickRelease(g, { drafts: true, r5: true })) : null;
  });

  /** A newer release still in ballot (v3), if the data has one. */
  protected readonly ballot = computed(() => {
    const g = this.guide();
    const r = this.release();
    return g?.releases.find((x) => x !== r && !isPublished(x) && x.status !== 'withdrawn' && isR5(x)) ?? null;
  });

  protected readonly v3Tag = computed(() => v3InBallot(this.guide()));
  protected readonly loadError = this.guideData.error;

  protected readonly status = releaseStatus;
  protected readonly month = monthYear;
  protected readonly parties = partyText;
  protected readonly isR4 = isR4Release;

  protected back(e: MouseEvent) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (this.fromTable) this.location.back();
    else void this.router.navigateByUrl('/browsr/guides');
  }
}
