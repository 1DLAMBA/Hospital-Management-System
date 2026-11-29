import { Component, OnInit, OnDestroy } from '@angular/core';
import { UserService } from '../../../../endpoints/user.service';
import { UserResource } from '../../../../../resources/user.model';
import { AppointmentResource } from '../../../../../resources/appointment.model';
import { DoctorResource } from '../../../../../resources/doctor.model';
import { ClientsService } from '../../../../endpoints/clients.service';
import { AppointmentsService } from '../../../../endpoints/appointments.service';
import moment from 'moment';
import { DoctorsService } from '../../../../endpoints/doctors.service';
import { NursesService } from '../../../../endpoints/nurses.service';
import { OtherProfessionalsService } from '../../../../endpoints/other-professionals.service';
import { ConversationService } from '../../../../endpoints/conversation.service';
import { ProfessionalsService } from '../../../../endpoints/professionals.service';
import { Subscription, filter } from 'rxjs';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { OverlayPanel } from 'primeng/overlaypanel';
import { environment } from '../../../../../environments/environment';

/** One professional the client has an appointment history with — just enough to draw the story bubble. */
interface RecentProfessional {
  type: 'doctor' | 'nurse' | 'other_professional';
  id: number;
  name: string;
  passport?: string | null;
  subtitle?: string | null;
}

/** The other side of the client's most recently active conversation. */
interface RecentConversation {
  receiverId: number;
  receiverName: string;
  receiverPassport?: string | null;
  receiverEmail?: string | null;
  receiverPhoneno?: string | null;
  receiverGender?: string | null;
  receiverUserType?: string | null;
  /** Specialization (doctor/nurse) or professional_type (other_professional) — fetched separately, the conversation itself doesn't carry it. */
  subtitle?: string | null;
}

@Component({
  selector: 'app-client-panel',
  templateUrl: './client-panel.component.html',
  styleUrls: ['./client-panel.component.css']
})
export class ClientPanelComponent implements OnInit, OnDestroy {
  id: any;
  user!: any
  data: any;
  options: any;
  products!: any;
  date: Date | undefined;
  upc_appt: AppointmentResource[] | any;
  doctor!: DoctorResource;
  appointment: AppointmentResource[] | any = [];
  acceptedAppointment!: AppointmentResource[] | any;
  pendingAppointment!: any[];
  recentAppt!: any;
  complaint!: string;
  acceptedAppointmentNum: any;
  today!: Date;
  previousAppointment!: AppointmentResource[];
  ThisMonth: any;
  doctorResource:DoctorResource[]=[];
  loading: boolean = true;
  private routerSubscription: Subscription | undefined;

  // Story-ring strip of recently-consulted professionals + their tap-up mini card.
  avatarBase = environment.apiUrl + '/file/get/';
  recentProfessionals: RecentProfessional[] = [];
  selectedProfessional: RecentProfessional | null = null;
  professionalDetail: any = null;
  loadingProfessionalDetail = false;

  // Most recently active conversation, shown in place of the old appointment summary.
  recentConversation: RecentConversation | null = null;
  loadingConversation = false;

  constructor(
    private userEndpoint: UserService,
    private appointmentEndpoint: AppointmentsService,
    private clientEndpoint: ClientsService,
    private doctorEnpoint: DoctorsService,
    private nurseEndpoint: NursesService,
    private otherProfessionalEndpoint: OtherProfessionalsService,
    private conversationEndpoint: ConversationService,
    private professionalsEndpoint: ProfessionalsService,
    private route: ActivatedRoute,
    private router: Router
  ){
    // Initialize collections to avoid template errors before data arrives
    this.upc_appt = [];
    this.pendingAppointment = [];
    this.previousAppointment = [] as any;
    this.data = { labels: [], datasets: [] };
    this.date = new Date(); // Initialize calendar date
    this.appointment = [];
    this.acceptedAppointment = [];
    this.recentAppt = null;
  }
  ngOnInit(): void {
    this.loading = true;
    this.setupChartOptions();
    // Load immediately using localStorage id
    this.id = localStorage.getItem('id');
    this.loadAllData();

    // Reload when navigating back to this panel
    this.routerSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event: NavigationEnd) => {
        const url = event.urlAfterRedirects || event.url;
        // Reload when navigating to client-panel route
        if (url === '/panel/client-panel' || url.includes('/panel/client-panel')) {
          setTimeout(() => {
            if (this.router.url === url || this.router.url.includes('/panel/client-panel')) {
              this.loading = true;
              // Reset data to prevent null errors
              this.appointment = [];
              this.acceptedAppointment = [];
              this.pendingAppointment = [];
              this.previousAppointment = [];
              this.recentAppt = null;
              this.recentConversation = null;
              this.loadAllData();
            }
          }, 100);
        }
      });
  }

  loadAllData(): void {
    if (!this.id) {
      this.id = localStorage.getItem('id');
    }
    if (!this.id) {
      this.loading = false;
      return;
    }
    // Delegate to existing getUser which chains the data fetching
    this.getUser();
    this.loadRecentConversation();
  }

  ngOnDestroy(): void {
    if (this.routerSubscription) {
      this.routerSubscription.unsubscribe();
    }
  }

  setupChartOptions(): void {
    const documentStyle = getComputedStyle(document.documentElement);
    const textColor = documentStyle.getPropertyValue('--text-color');
    const textColorSecondary = documentStyle.getPropertyValue('--text-color-secondary');
    const surfaceBorder = documentStyle.getPropertyValue('--surface-border');
    
    this.options = {
      maintainAspectRatio: false,
      aspectRatio: 0.8,
      plugins: {
        legend: {
          labels: {
            color: '#46507a',
            usePointStyle: true,
            pointStyle: 'circle',
            boxWidth: 8,
            padding: 16,
            font: { family: 'IBM Plex Sans', size: 12 }
          }
        }
      },
      scales: {
        x: {
          ticks: {
            color: '#737c9e',
            font: { family: 'IBM Plex Sans', size: 12 }
          },
          grid: {
            display: false,
            drawBorder: false
          }
        },
        y: {
          beginAtZero: true,
          min: 0,
          ticks: {
            color: '#737c9e',
            stepSize: 1,
            font: { family: 'IBM Plex Sans', size: 12 }
          },
          grid: {
            color: '#eef1f6',
            drawBorder: false
          }
        }
      }
    };
  }

  splitComplaint(complaint: string) {
    const words = complaint.split(' ');
    return words.slice(0, 2).join(' ');
  }

  getDoctor(){
    this.doctorEnpoint.get().subscribe({
      next:(response:any)=>{
        this.doctorResource=response.doctor;
      }
    })
  }

  getUser() {
    this.userEndpoint.get(this.id).subscribe({
      next: (response: any) => {
        this.user = response.user
        this.appointmentEndpoint.get(this.user.clients.id, 'client').subscribe({
          next: (response: any) => {
            this.appointment = response.appointments;
            this.acceptedAppointment = this.appointment.filter((user: any) => user.status == 'Accepted');
            this.upc_appt = this.appointment.filter((user: any) => {
              const appointmentDate = new Date(user.date_time);
              const today = new Date();
              return appointmentDate.getDate() >= today.getDate();
            });
            const jan= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '01';
            }).length;
            const feb= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '02';
            }).length;
            const mar= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '03';
            }).length;
            const apr= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '04';
            }).length;
            const may= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '05';
            }).length;
            const jun= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '06';
            }).length;
            const jul= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '07';
            }).length;
            const aug= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '08';
            }).length;
            const sep= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '09';
            }).length;
            const oct= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '10';
            }).length;
            const nov= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '11';
            }).length;
            const dec= this.appointment.filter((appointment: any) => {
              const month = moment(appointment.date_time).format('MM');
              return appointment.status === 'Accepted' && month === '12';
            }).length;

            this.data = {
              labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
              datasets: [
                {
                  label: 'Visits',
                  backgroundColor: '#0055aa',
                  borderColor: '#0055aa',
                  data: [jan, feb, mar, apr, may, jun, jul, aug, sep, oct, nov, dec]
                }
              ]
            };
            console.log("MONTH", this.ThisMonth);
            
            this.acceptedAppointmentNum = this.appointment.filter((user: any) => user.status == 'Accepted').length;
            const date = new Date();
            this.previousAppointment = this.acceptedAppointment.filter((user: any) => {
              const appointmentDate = new Date(user.date_time);
              const today = new Date();
              return appointmentDate < today;
            });

            console.log(this.upc_appt, this.appointment);
            
            this.recentAppt = this.acceptedAppointment[0];

            this.complaint = this.splitComplaint(this.recentAppt?.symptoms || '')
            this.pendingAppointment = this.appointment.filter((user: any) => {
              const appointmentDate = new Date(user.date_time);
              const today = new Date();
              return appointmentDate > today ;
            });
            this.buildRecentProfessionals();
            this.loading = false;
          },
          error: (err: any) => {
            console.error('Error loading appointments:', err);
            this.loading = false;
          }
        })
      },
      error: (err: any) => {
        console.error('Error loading user:', err);
        this.loading = false;
      }
    })
  }

  /** One story bubble per distinct professional, most recent appointment first. */
  private buildRecentProfessionals(): void {
    const seen = new Set<string>();
    const sorted = [...(this.appointment || [])].sort(
      (a: any, b: any) => new Date(b.date_time).getTime() - new Date(a.date_time).getTime()
    );
    const list: RecentProfessional[] = [];
    for (const appt of sorted) {
      let entry: RecentProfessional | null = null;
      if (appt.doctor?.id && appt.doctor?.user) {
        entry = { type: 'doctor', id: appt.doctor.id, name: appt.doctor.user.name, passport: appt.doctor.user.passport, subtitle: appt.doctor.specialization };
      } else if (appt.other_professional?.id && appt.other_professional?.user) {
        entry = { type: 'other_professional', id: appt.other_professional.id, name: appt.other_professional.user.name, passport: appt.other_professional.user.passport, subtitle: appt.other_professional.professional_type };
      } else if (appt.nurse?.id && appt.nurse?.user) {
        entry = { type: 'nurse', id: appt.nurse.id, name: appt.nurse.user.name, passport: appt.nurse.user.passport, subtitle: appt.nurse.specialization };
      }
      if (!entry) continue;
      const key = `${entry.type}:${entry.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(entry);
    }

    if (list.length) {
      this.recentProfessionals = list;
    } else {
      // No consult history yet — show the general directory instead of hiding the row.
      this.loadFallbackProfessionals();
    }
  }

  /** Shown when the client has no appointment history: a sample of available professionals on the platform. */
  private loadFallbackProfessionals(): void {
    this.professionalsEndpoint.get({ availability: 'available' }).subscribe({
      next: (response: any) => {
        const sections = response?.sections || {};
        const list: RecentProfessional[] = [];

        for (const item of sections.doctors?.items || []) {
          if (item?.id && item?.user) {
            list.push({ type: 'doctor', id: item.id, name: item.user.name, passport: item.user.passport, subtitle: item.specialization });
          }
        }
        for (const item of sections.nurses?.items || []) {
          if (item?.id && item?.user) {
            list.push({ type: 'nurse', id: item.id, name: item.user.name, passport: item.user.passport, subtitle: item.specialization });
          }
        }
        for (const item of sections.other_professionals?.items || []) {
          if (item?.id && item?.user) {
            list.push({ type: 'other_professional', id: item.id, name: item.user.name, passport: item.user.passport, subtitle: item.professional_type });
          }
        }

        this.recentProfessionals = list;
      },
      error: () => { this.recentProfessionals = []; }
    });
  }

  firstName(name?: string | null): string {
    return (name || '').trim().split(' ')[0] || '?';
  }

  initial(name?: string | null): string {
    return (name || '?').trim().charAt(0).toUpperCase();
  }

  /** Used only while a specialization hasn't come back yet (or never will). */
  roleLabel(userType?: string | null): string {
    switch (userType) {
      case 'doctor': return 'Doctor';
      case 'nurse': return 'Nurse';
      case 'other_professional': return 'Specialist';
      default: return '';
    }
  }

  /** Opens the mini profile card and fetches the fee/availability it needs (not carried on the appointment). */
  openProfessionalCard(event: Event, panel: OverlayPanel, pro: RecentProfessional): void {
    this.selectedProfessional = pro;
    this.professionalDetail = null;
    this.loadingProfessionalDetail = true;
    panel.show(event);

    const onLoaded = (detail: any) => { this.professionalDetail = detail; this.loadingProfessionalDetail = false; };
    const onError = () => { this.loadingProfessionalDetail = false; };

    if (pro.type === 'doctor') {
      this.doctorEnpoint.getSingle(pro.id).subscribe({ next: (r: any) => onLoaded(r.doctor), error: onError });
    } else if (pro.type === 'nurse') {
      this.nurseEndpoint.getSingle(pro.id).subscribe({ next: (r: any) => onLoaded(r.nurse), error: onError });
    } else {
      this.otherProfessionalEndpoint.getSingle(pro.id).subscribe({ next: (r: any) => onLoaded(r.other_professional), error: onError });
    }
  }

  /** The one conversation, across all professionals, that was most recently active. */
  private loadRecentConversation(): void {
    this.loadingConversation = true;
    this.conversationEndpoint.getConversations(this.id).subscribe({
      next: (response: any) => {
        const list = [...(response?.data || [])].sort(
          (a: any, b: any) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        );
        const top = list[0];
        const mine = Number(this.id);
        const receiver = top ? (Number(top.user_one_id) === mine ? top.user_two : top.user_one) : null;

        if (!receiver) {
          this.recentConversation = null;
          this.loadingConversation = false;
          return;
        }

        const base: RecentConversation = {
          receiverId: receiver.id,
          receiverName: receiver.name,
          receiverPassport: receiver.passport,
          receiverEmail: receiver.email,
          receiverPhoneno: receiver.phoneno,
          receiverGender: receiver.gender,
          receiverUserType: receiver.user_type,
          subtitle: null,
        };
        this.recentConversation = base;
        this.loadingConversation = false;
        this.loadConversationSubtitle(receiver.id, receiver.user_type);
      },
      error: () => { this.loadingConversation = false; }
    });
  }

  /** The card shows what the professional practises, not the last chat line — fetched separately since the conversation API only returns the bare user. */
  private loadConversationSubtitle(userId: number, userType: string): void {
    const apply = (subtitle: string | null) => {
      if (this.recentConversation?.receiverId === userId) {
        this.recentConversation = { ...this.recentConversation, subtitle };
      }
    };
    if (userType === 'doctor') {
      this.doctorEnpoint.getDocUser(userId).subscribe({
        next: (r: any) => apply(r?.doctor?.specialization || null),
        error: () => apply(null),
      });
    } else if (userType === 'nurse') {
      this.nurseEndpoint.getNurseByUser(userId).subscribe({
        next: (r: any) => apply(r?.nurse?.specialization || null),
        error: () => apply(null),
      });
    } else if (userType === 'other_professional') {
      this.otherProfessionalEndpoint.getOtherProfessionalUser(userId).subscribe({
        next: (r: any) => apply(r?.other_professional?.professional_type || null),
        error: () => apply(null),
      });
    }
  }

  goToConversation(): void {
    const c = this.recentConversation;
    if (!c) return;
    this.router.navigate([`/panel/messages/${c.receiverId}`], {
      queryParams: {
        name: c.receiverName,
        dp: c.receiverPassport,
        email: c.receiverEmail,
        phoneno: c.receiverPhoneno,
        gender: c.receiverGender,
        user_type: c.receiverUserType,
      }
    });
  }

  goToSelectedProfile(panel: OverlayPanel): void {
    const pro = this.selectedProfessional;
    if (!pro) return;
    panel.hide();
    if (pro.type === 'nurse') {
      this.router.navigate(['panel/nurses/nurse-profile', pro.id]);
    } else {
      this.router.navigate(['panel/doctors/profile', pro.id], { queryParams: { type: pro.type } });
    }
  }
}

