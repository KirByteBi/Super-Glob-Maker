import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  it('renders the game canvas and starts the runtime', () => {
    const start = vi.fn();
    window.SGM = {
      Controller: {
        AppController: class {
          start(): void {
            start();
          }
        },
      },
    };

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#game')).toBeTruthy();
    expect(start).toHaveBeenCalledTimes(1);
  });
});
